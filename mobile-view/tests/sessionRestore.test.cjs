// Run with node --experimental-vm-modules --test mobile-view/tests/sessionRestore.test.cjs.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

async function load(file, dependencies, globals = {}) {
  const context = vm.createContext(globals);
  const source = readFileSync(join(__dirname, file), 'utf8');
  const module = new vm.SourceTextModule(stripTypeScriptTypes(source), { context });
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

function deferred() {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
}

function loadMobileStorage(storage) {
  return load('../src/services/sessionStorage.ts', {
    '@react-native-async-storage/async-storage': { default: storage },
  });
}

function mobileStorage() {
  const data = new Map([['authToken', 'old-token'], ['userData', '{"name":"Old"}']]);
  return {
    data,
    getItem: async (key) => data.get(key) ?? null,
    setItem: async (key, value) => { data.set(key, value); },
    removeItem: async (key) => { data.delete(key); },
    multiSet: async (pairs) => { for (const [key, value] of pairs) data.set(key, value); },
    multiRemove: async (keys) => { for (const key of keys) data.delete(key); },
  };
}

test('mobile restore and API token reads wait for logout cleanup', async (t) => {
  const storage = mobileStorage();
  const clearing = deferred();
  const started = deferred();
  const remove = storage.multiRemove;
  storage.multiRemove = async (keys) => {
    started.resolve();
    await clearing.promise;
    await remove(keys);
  };
  storage.getItem = t.mock.fn(storage.getItem);
  const sessions = await loadMobileStorage(storage);
  const previous = await sessions.readCredentials();
  const logout = sessions.clearCredentials();
  await started.promise;
  const restore = sessions.readCredentials();
  const apiToken = sessions.readStoredToken();
  const publish = t.mock.fn();
  const lateResult = sessions.commitRestoredUser(previous, '{"name":"Stale"}', publish);
  assert.equal(storage.getItem.mock.callCount(), 2);
  clearing.resolve();
  await logout;
  assert.equal(await restore, null);
  assert.equal(await apiToken, null);
  await lateResult;
  assert.equal(publish.mock.callCount(), 0);
  assert.equal(storage.data.size, 0);
});

test('an older mobile refresh cannot overwrite newer permissions in memory or storage', async () => {
  for (const olderData of [null, '{"permissions":["outdated"]}']) {
    const storage = mobileStorage();
    const sessions = await loadMobileStorage(storage);
    const older = await sessions.readCredentials();
    const olderResponse = deferred();
    let visible;
    const commitOlder = olderResponse.promise.then(() =>
      sessions.commitRestoredUser(older, olderData, () => { visible = 'old'; }));

    const newer = await sessions.readCredentials();
    assert.equal(older.revision, newer.revision);
    const fresh = '{"permissions":["fresh"]}';
    await sessions.commitRestoredUser(newer, fresh, () => { visible = 'fresh'; });
    olderResponse.resolve();
    await commitOlder;
    assert.equal(visible, 'fresh');
    assert.equal(storage.data.get('userData'), fresh);
  }
});

test('mobile logout supersedes a pending login response and an in-progress credential write', async (t) => {
  for (const pause of ['request', 'write']) {
    const storage = mobileStorage();
    const pending = deferred();
    const started = deferred();
    const write = storage.multiSet;
    if (pause === 'write') storage.multiSet = async (pairs) => {
      started.resolve();
      await pending.promise;
      await write(pairs);
    };
    const sessions = await loadMobileStorage(storage);
    const publish = t.mock.fn();
    const login = sessions.commitLogin(async () => {
      if (pause === 'request') {
        started.resolve();
        await pending.promise;
      }
      return { token: 'late-token', user: { name: 'Late' } };
    }, publish);
    await started.promise;
    const logout = sessions.clearCredentials();
    pending.resolve();
    await Promise.all([login, logout]);
    assert.equal(await sessions.readCredentials(), null);
    assert.equal(publish.mock.callCount(), 0);
    assert.equal(storage.data.size, 0);
  }
});

test('a slower earlier mobile login cannot overwrite a newer login', async (t) => {
  const sessions = await loadMobileStorage(mobileStorage());
  const pending = deferred();
  const publish = t.mock.fn();
  const old = sessions.commitLogin(() => pending.promise, publish);
  await sessions.commitLogin(async () => ({ token: 'new-token', user: { name: 'New' } }), publish);
  pending.resolve({ token: 'late-token', user: { name: 'Late' } });
  await old;
  assert.equal((await sessions.readCredentials()).token, 'new-token');
  assert.equal(publish.mock.callCount(), 1);
});

test('mobile refresh keeps cached data offline and clears it only on auth rejection', async () => {
  const cached = { _id: 'user', name: 'Cached' };
  let get = async () => ({ name: 'Fresh' });
  const { restoreSession } = await load('../src/services/restoreSession.ts', {
    './api': { apiService: { get: (path) => { assert.equal(path, '/auth/me'); return get(); } } },
  });
  assert.deepEqual({ ...await restoreSession(cached) }, { _id: 'user', name: 'Fresh' });
  for (const failure of [new Error('offline'), { response: { status: 500 } }, { response: { status: 503 } }]) {
    get = async () => { throw failure; };
    assert.equal(await restoreSession(cached), cached);
  }
  for (const code of [undefined, 'DEVICE_SIGNED_OUT']) {
    get = async () => { throw { response: { status: 401, data: { code } } }; };
    assert.equal(await restoreSession(cached), null);
  }
});

test('mobile GET preserves device sign-out notification, request token and HTTP rejection', async () => {
  let rejectResponse;
  let notification;
  const { apiService, setDeviceSignedOutHandler } = await load('../src/services/api.ts', {
    axios: {
      default: {
        interceptors: { response: { use: (_handler, reject) => { rejectResponse = reject; } } },
        get: (_url, config) => rejectResponse({
          config,
          message: 'timeout',
          response: { status: 401, data: { code: 'DEVICE_SIGNED_OUT', message: 'Device reset' } },
        }),
      },
    },
    './sessionStorage': { readStoredToken: async () => null },
    'react-native': { Platform: { OS: 'android' } },
  }, { process: { env: {} }, window: { location: { hostname: 'localhost' } } });
  setDeviceSignedOutHandler((...args) => { notification = [...args]; });
  apiService.setToken('old-token');
  await assert.rejects(apiService.get('/auth/me'), (error) => error.response.status === 401);
  assert.deepEqual(notification, ['Device reset', 'Bearer old-token']);
});

function loadWebAuth(storage, request, window = new EventTarget()) {
  return load('../../lib/auth.ts', {
    './api': { apiRequest: (path, options) => {
      assert.equal(path, '/auth/me');
      assert.ok(options.signal instanceof AbortSignal);
      return request();
    } },
    './permissions': { readAuthUser: () => JSON.parse(storage.get('authUser') ?? 'null') },
  }, {
    window,
    localStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: (key) => storage.delete(key),
    },
    AbortController,
    Event,
    setTimeout,
    clearTimeout,
  });
}

test('web restoration clears rejected credentials and keeps them on success or temporary failure', async () => {
  const storage = new Map();
  let request;
  const { restoreSession } = await loadWebAuth(storage, () => request());
  assert.equal(await restoreSession(), null);
  for (const failure of [null, new Error('offline'), { status: 503 }, { status: 401 }]) {
    storage.set('authToken', 'old-token');
    storage.set('authUser', 'cached-user');
    request = async () => { if (failure) throw failure; };
    const rejected = failure?.status === 401;
    assert.equal(await restoreSession(), rejected ? null : 'old-token');
    assert.equal(storage.get('authToken'), rejected ? undefined : 'old-token');
    assert.equal(storage.get('authUser'), rejected ? undefined : 'cached-user');
  }
});

test('web permission 401 clears matching credentials before notifying the guard', async () => {
  const cached = { token: 'old-token', permissions: ['old'] };
  const storage = new Map([['authToken', cached.token], ['authUser', JSON.stringify(cached)]]);
  const window = new EventTarget();
  let response = { status: 503 };
  const { refreshSessionPermissions, SESSION_INVALIDATED_EVENT } = await loadWebAuth(
    storage, async () => { throw response; }, window,
  );
  const notifications = [];
  window.addEventListener(SESSION_INVALIDATED_EVENT, () => {
    notifications.push([storage.has('authToken'), storage.has('authUser')]);
  });
  const { signal } = new AbortController();
  assert.deepEqual(await refreshSessionPermissions(cached.token, signal), cached);
  assert.deepEqual(notifications, []);

  response = { status: 401 };
  assert.equal(await refreshSessionPermissions(cached.token, signal), undefined);
  assert.deepEqual(notifications, [[false, false]]);
  assert.equal(storage.size, 0);
});

test('a stale web permission 401 leaves the replacement session and guard alone', async () => {
  const storage = new Map([['authToken', 'old-token']]);
  const pending = deferred();
  const window = new EventTarget();
  const { refreshSessionPermissions, SESSION_INVALIDATED_EVENT } = await loadWebAuth(
    storage, async () => { await pending.promise; throw { status: 401 }; }, window,
  );
  let notifications = 0;
  window.addEventListener(SESSION_INVALIDATED_EVENT, () => { notifications += 1; });
  const refresh = refreshSessionPermissions('old-token', new AbortController().signal);
  storage.set('authToken', 'new-token');
  storage.set('authUser', '{"token":"new-token"}');
  pending.resolve();
  assert.equal(await refresh, undefined);
  assert.equal(notifications, 0);
  assert.equal(storage.get('authToken'), 'new-token');
  assert.equal(storage.get('authUser'), '{"token":"new-token"}');
});

test('web guard requires a fresh verdict when the token changes during restore', async () => {
  for (const rejectReplacement of [false, true]) {
    const storage = new Map([['authToken', 'old-token']]);
    const first = deferred();
    const second = deferred();
    const started = deferred();
    const requests = [];
    const { restoreSession } = await loadWebAuth(storage, async () => {
      const token = storage.get('authToken');
      requests.push(token);
      if (token === 'old-token') {
        await first.promise;
        throw { status: 401 };
      }
      started.resolve();
      await second.promise;
      if (rejectReplacement) throw { status: 401 };
    });
    let finished = false;
    const restore = restoreSession().then((value) => { finished = true; return value; });
    storage.set('authToken', 'replacement-token');
    first.resolve();
    await started.promise;
    assert.equal(finished, false);
    second.resolve();
    assert.equal(await restore, rejectReplacement ? null : 'replacement-token');
    assert.deepEqual(requests, ['old-token', 'replacement-token']);
  }
});

test('web permission results cannot repopulate a cleared cache or overwrite a replacement session', async () => {
  for (const change of ['logout', 'replace', 'abort']) {
    const storage = new Map([['authToken', 'old-token'], ['authUser', '{"token":"old-token"}']]);
    const pending = deferred();
    const { refreshSessionPermissions } = await loadWebAuth(storage, () => pending.promise);
    const controller = new AbortController();
    const refresh = refreshSessionPermissions('old-token', controller.signal);
    if (change === 'logout') {
      storage.clear();
    } else if (change === 'replace') {
      storage.set('authToken', 'new-token');
      storage.set('authUser', '{"token":"new-token"}');
    } else {
      controller.abort();
    }
    const current = storage.get('authUser');
    pending.resolve({ name: 'Stale permissions' });
    assert.equal(await refresh, undefined);
    assert.equal(storage.get('authUser'), current);
  }
});
