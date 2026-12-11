// Run with node --experimental-vm-modules --test tests/webSessionGateway.test.cjs.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = join(__dirname, '..');
const SECRET = 'synthetic-web-channel-secret';

async function load(file, dependencies, globals = {}) {
  const context = vm.createContext({ URL, ...globals });
  const source = readFileSync(join(root, file), 'utf8');
  const module = new vm.SourceTextModule(stripTypeScriptTypes(source), { context, identifier: file });
  await module.link((name) => {
    assert.ok(Object.hasOwn(dependencies, name), `Unexpected dependency: ${name}`);
    const exports = Object.entries(dependencies[name]);
    return new vm.SyntheticModule(exports.map(([key]) => key), function () {
      for (const [key, value] of exports) this.setExport(key, value);
    }, { context });
  });
  await module.evaluate();
  return module.namespace;
}

test('the gateway fails closed and never sends the secret to the browser', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { status: 200, json: async () => ({ token: 'issued', role: 'Executive' }) };
  };
  const { forwardWebLogin } = await load('lib/server/webSessionGateway.ts', {});

  for (const env of [{}, { secret: SECRET }, { backendUrl: 'https://api.vedutech.com' }, { secret: '', backendUrl: 'https://api.vedutech.com' }]) {
    const blocked = await forwardWebLogin({ mobile: '9000000000', password: 'pw', deviceId: 'stolen' }, env, fetchImpl);
    assert.equal(blocked.status, 503);
    assert.equal(blocked.body.code, 'WEB_CHANNEL_UNAVAILABLE');
    assert.equal(JSON.stringify(blocked.body).includes(SECRET), false);
  }
  assert.equal(calls.length, 0);

  const ok = await forwardWebLogin({
    mobile: '9000000000',
    password: 'pw',
    deviceId: 'other-phone',
    installationCredential: 'secret-value',
    recoveryCode: 'code',
  }, { secret: SECRET, backendUrl: 'https://api.vedutech.com/api/' }, fetchImpl);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.vedutech.com/api/auth/login');
  assert.equal(calls[0].init.headers['X-CRM-Web-Channel'], SECRET);
  assert.equal(calls[0].init.redirect, 'manual');
  assert.deepEqual(JSON.parse(calls[0].init.body), { mobile: '9000000000', password: 'pw' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.token, 'issued');
  assert.equal(JSON.stringify(ok.body).includes(SECRET), false);

  const down = await forwardWebLogin(
    { mobile: '9000000000', password: 'pw' },
    { secret: SECRET, backendUrl: 'https://api.vedutech.com' },
    async () => { throw new Error('offline'); },
  );
  assert.equal(down.status, 503);
  assert.equal(JSON.stringify(down.body).includes(SECRET), false);
});

test('the gateway rejects a bad upstream and does not follow redirects', async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    return { status: 302, json: async () => ({ token: 'issued', location: 'https://evil.example' }) };
  };
  const { forwardWebLogin } = await load('lib/server/webSessionGateway.ts', {});
  const env = { secret: SECRET, backendUrl: 'https://api.vedutech.com' };

  const redirected = await forwardWebLogin({ mobile: '9000000000', password: 'pw' }, env, fetchImpl);
  assert.equal(redirected.status, 503);
  assert.equal(JSON.stringify(redirected.body).includes('evil.example'), false);
  assert.equal(JSON.stringify(redirected.body).includes(SECRET), false);

  const crashed = await forwardWebLogin({ mobile: '9000000000', password: 'pw' }, env, async () => ({
    status: 500,
    json: async () => ({ message: `db down ${SECRET}`, token: 'issued' }),
  }));
  assert.equal(crashed.status, 503);
  assert.equal(JSON.stringify(crashed.body).includes(SECRET), false);
  assert.equal(crashed.body.token, undefined);

  for (const backendUrl of [
    'https://user:pw@api.vedutech.com',
    'https://api.vedutech.com/api/auth/login',
    'file:///etc/passwd',
    'https://api.vedutech.com/?x=1',
  ]) {
    const blocked = await forwardWebLogin(
      { mobile: '9000000000', password: 'pw' },
      { secret: SECRET, backendUrl },
      fetchImpl,
    );
    assert.equal(blocked.status, 503);
  }
  const injected = await forwardWebLogin(
    { mobile: '9000000000', password: 'pw' },
    { secret: `${SECRET}\r\nX-Injected: 1`, backendUrl: 'https://api.vedutech.com' },
    fetchImpl,
  );
  assert.equal(injected.status, 503);
  const oversized = await forwardWebLogin(
    { mobile: '9000000000', password: 'p'.repeat(201) },
    env,
    fetchImpl,
  );
  assert.equal(oversized.status, 400);
  assert.equal(calls.length, 1);
});

test('website login posts only to the same-origin gateway', async () => {
  const calls = [];
  const storage = new Map();
  const { login } = await load('lib/auth.ts', {
    './api': { apiRequest: () => { throw new Error('direct API login'); } },
    './permissions': { readAuthUser: () => null },
  }, {
    fetch: async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ _id: '1', token: 'issued', role: 'Executive', name: 'A', email: 'a@b.c' }) };
    },
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    window: {},
  });
  const user = await login('9000000000', 'pw');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, '/api/auth/web-session');
  assert.equal(JSON.stringify(calls[0].init.headers).toLowerCase().includes('x-crm-web-channel'), false);
  assert.deepEqual(JSON.parse(calls[0].init.body), { mobile: '9000000000', password: 'pw' });
  assert.equal(storage.get('authToken'), 'issued');
  assert.equal(user.token, 'issued');
});

test('hosting can hold the server credential and the client bundle cannot', () => {
  const vercel = JSON.parse(readFileSync(join(root, 'vercel.json'), 'utf8'));
  assert.equal(vercel.framework, 'nextjs');
  const nextConfig = readFileSync(join(root, 'next.config.mjs'), 'utf8');
  const route = readFileSync(join(root, 'app/api/auth/web-session/route.ts'), 'utf8');
  const gateway = readFileSync(join(root, 'lib/server/webSessionGateway.ts'), 'utf8');
  const auth = readFileSync(join(root, 'lib/auth.ts'), 'utf8');
  assert.equal(/output\s*:\s*['"]export['"]/.test(nextConfig), false);
  assert.equal(nextConfig.includes('CRM_WEB_CHANNEL_SECRET'), false);
  assert.equal(route.includes('process.env.NEXT_PUBLIC'), false);
  assert.equal(/process\.env\.NEXT_PUBLIC/.test(gateway), false);
  assert.equal(auth.includes('CRM_WEB_CHANNEL_SECRET'), false);
  assert.equal(auth.includes('X-CRM-Web-Channel'), false);
  const railway = JSON.parse(readFileSync(join(root, '../CRM-BACKEND/railway.json'), 'utf8'));
  assert.equal(railway.build.builder, 'DOCKERFILE');
});
