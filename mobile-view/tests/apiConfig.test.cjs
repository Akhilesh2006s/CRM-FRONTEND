const assert = require('node:assert/strict');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { transformFileSync } = require('@babel/core');

const source = join(__dirname, '../src/services/api.ts');
const urlKey = 'EXPO_PUBLIC_API_URL';
const modeKey = 'EXPO_PUBLIC_USE_PRODUCTION';
const local = { [modeKey]: 'false', [urlKey]: 'http://192.168.1.12:5001' };

function transform(platform, isDev) {
  return transformFileSync(source, {
    cwd: join(__dirname, '..'),
    caller: { name: 'metro', bundler: 'metro', platform, isDev, isServer: false, supportsStaticESM: false },
  });
}

function load({ code }, env, hostname) {
  const exports = {};
  const modules = {
    axios: { interceptors: { response: { use() {} } } },
    './sessionStorage': {},
    'expo/virtual/env': { env },
  };
  vm.runInNewContext(code, {
    exports,
    window: hostname && { location: { hostname } },
    require(name) {
      if (name.startsWith('@babel/runtime/')) return require(name);
      assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`);
      return modules[name];
    },
  });
  return exports;
}

for (const [platform, hostname] of [['android'], ['ios'], ['web', 'localhost']]) {
  test(`Expo ${platform} dev Babel transform supplies the explicitly configured LAN URL`, () => {
    const transformed = transform(platform, true);
    assert.deepEqual([...transformed.metadata.publicEnvVars].sort(), [urlKey, modeKey]);
    assert.equal(load(transformed, local, hostname).DEV_API_URL, 'http://192.168.1.12:5001/api');
  });
}

test('explicit local mode fails closed on native and localhost web', () => {
  const invalid = [
    undefined, '', '192.168.1.12:5001', 'http://192.168.1.12:99999',
    'http://192.168.1.12:5001@public.example.test/api',
    'https://public.example.test/api', 'http://8.8.8.8/api', 'http://0177.0.0.1/api',
  ];
  for (const [platform, hostname] of [['android'], ['ios'], ['web', 'localhost']]) {
    const transformed = transform(platform, true);
    for (const value of invalid) {
      assert.throws(() => load(transformed, { ...local, [urlKey]: value }, hostname), /Local API testing requires EXPO_PUBLIC_API_URL/);
    }
  }
});

test('Expo localhost web uses the configured API when explicit local mode is off', () => {
  assert.equal(load(transform('web', true), {}, 'localhost').DEV_API_URL, 'https://api.vedutech.com/api');
  assert.equal(
    load(transform('web', true), { [urlKey]: 'https://api.vedutech.com/api' }, 'localhost').DEV_API_URL,
    'https://api.vedutech.com/api',
  );
});

test('Expo release Babel transform keeps the production default and inlines an explicit release URL', () => {
  const previous = [process.env[urlKey], process.env[modeKey]];
  try {
    delete process.env[urlKey];
    delete process.env[modeKey];
    const defaults = load(transform('android', false));
    assert.equal(defaults.DEV_API_URL, defaults.PROD_API_URL);

    process.env[urlKey] = 'https://release.example.test/api/';
    const transformed = transform('ios', false);
    assert.doesNotMatch(transformed.code, /expo\/virtual\/env|process\.env\.EXPO_PUBLIC_/);
    assert.equal(load(transformed).DEV_API_URL, 'https://release.example.test/api');
  } finally {
    for (const [index, key] of [urlKey, modeKey].entries()) {
      if (previous[index] === undefined) delete process.env[key];
      else process.env[key] = previous[index];
    }
  }
});
