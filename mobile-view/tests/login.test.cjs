// Run with node --experimental-vm-modules --test tests/login.test.cjs.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { stripTypeScriptTypes } = require('node:module');
const { join } = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

async function loadService(name, dependencies, globals = {}) {
  const filename = join(__dirname, '../src/services', `${name}.ts`);
  const context = vm.createContext({ ...globals });
  const service = new vm.SourceTextModule(stripTypeScriptTypes(readFileSync(filename, 'utf8')), {
    context,
    identifier: filename,
  });
  await service.link((dependency) => {
    assert.ok(Object.hasOwn(dependencies, dependency), `Unexpected dependency: ${dependency}`);
    const exports = dependencies[dependency];
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await service.evaluate();
  return service.namespace;
}

async function setupDevice(t, platform, lookup, storedId = null, existingSecret = null) {
  let secureValue = existingSecret;
  const secureWrites = [];
  const storage = {
    getItem: async () => storedId,
    setItem: t.mock.fn(async (_key, value) => { storedId = value; }),
  };
  const delays = [];
  const { getLoginDevice } = await loadService('loginDevice', {
    '@react-native-async-storage/async-storage': { default: storage },
    'expo-application': {
      getAndroidId: platform === 'android' ? lookup : undefined,
      getIosIdForVendorAsync: platform === 'ios' ? lookup : undefined,
    },
    'expo-secure-store': {
      getItemAsync: async () => secureValue,
      setItemAsync: async (_key, value) => { secureValue = value; secureWrites.push(value); },
    },
    'react-native': { Platform: { OS: platform } },
  }, {
    crypto: globalThis.crypto,
    setTimeout: (callback, delay) => {
      delays.push(delay);
      return setImmediate(callback);
    },
    clearTimeout: clearImmediate,
  });
  return { getLoginDevice, storage, delays, secureWrites: () => secureWrites };
}

function loadLogin(getLoginDevice, post) {
  return loadService('login', {
    './api': { apiService: { post } },
    './loginDevice': { getLoginDevice },
  });
}

test('iOS retries a null ID and a thrown lookup, then includes the original legacy ID', async (t) => {
  const results = [null, new Error('temporarily unavailable'), 'vendor-id'];
  const lookup = t.mock.fn(async () => {
    const result = results.shift();
    if (result instanceof Error) throw result;
    return result;
  });
  const { getLoginDevice, delays, storage } = await setupDevice(t, 'ios', lookup, 'dev-original');
  assert.deepEqual({ ...await getLoginDevice() }, { deviceId: 'ios-vendor-id' });
  assert.deepEqual(delays, [1000, 150, 1000, 300, 1000]);
  assert.equal(storage.setItem.mock.callCount(), 0);
});

test('Android uses its native ID without creating a new legacy ID', async (t) => {
  const { getLoginDevice, delays, storage } = await setupDevice(t, 'android', () => 'android-id');
  assert.deepEqual({ ...await getLoginDevice() }, { deviceId: 'android-android-id' });
  assert.deepEqual(delays, []);
  assert.equal(storage.setItem.mock.callCount(), 0);
});

test('pending iOS lookups time out and login uses a secure installation credential', async (t) => {
  const lookup = t.mock.fn(() => new Promise(() => {}));
  const { getLoginDevice, storage, delays, secureWrites } = await setupDevice(t, 'ios', lookup, 'dev-existing');
  const post = t.mock.fn(async () => ({ token: 'mock-token' }));
  const { submitLogin } = await loadLogin(getLoginDevice, post);
  assert.deepEqual(await submitLogin('9999999999', 'mock-password'), { token: 'mock-token' });
  assert.equal(lookup.mock.callCount(), 3);
  assert.deepEqual(delays, [1000, 150, 1000, 300, 1000]);
  assert.equal(storage.setItem.mock.callCount(), 0);
  assert.equal(secureWrites().length, 1);
  const body = post.mock.calls[0].arguments[1];
  assert.equal(body.deviceId, undefined);
  assert.equal(body.legacyDeviceId, undefined);
  assert.equal(body.installationCredential, secureWrites()[0]);
  assert.equal(body.installationCredential.includes('dev-existing'), false);
});

test('Android retries a throwing native lookup then uses the same installation credential', async (t) => {
  const lookup = t.mock.fn(() => { throw new Error('native module unavailable'); });
  const { getLoginDevice, storage, delays, secureWrites } = await setupDevice(t, 'android', lookup, 'dev-existing');
  const first = await getLoginDevice();
  const second = await getLoginDevice();
  assert.equal(first.installationCredential, second.installationCredential);
  assert.equal(lookup.mock.callCount(), 6);
  assert.deepEqual(delays, [150, 300, 150, 300]);
  assert.equal(storage.setItem.mock.callCount(), 0);
  assert.equal(secureWrites().length, 1);
});

test('login submits a native ID without a legacy migration ID', async (t) => {
  const { getLoginDevice } = await setupDevice(t, 'android', () => 'native-id', 'dev-existing');
  const post = t.mock.fn(async () => ({ token: 'mock-token' }));
  const { submitLogin } = await loadLogin(getLoginDevice, post);
  assert.deepEqual(await submitLogin(' 9999999999 ', '  mock-password  ', ' recovery-code '), { token: 'mock-token' });
  const [path, body] = post.mock.calls[0].arguments;
  assert.equal(path, '/auth/mobile-login');
  assert.deepEqual({ ...body }, {
    mobile: '9999999999', password: 'mock-password', deviceId: 'android-native-id', recoveryCode: 'recovery-code',
  });
});

test('Expo web retains its existing stored ID behavior', async (t) => {
  const { getLoginDevice } = await setupDevice(t, 'web', undefined, 'dev-web');
  assert.deepEqual({ ...await getLoginDevice() }, { deviceId: 'dev-web', legacyDeviceId: 'dev-web' });
});

test('first Expo web login stores its ID and reuses it on a subsequent login', async (t) => {
  const { getLoginDevice, storage } = await setupDevice(t, 'web');
  const first = await getLoginDevice();
  assert.match(first.deviceId, /^dev-/);
  assert.equal(first.legacyDeviceId, first.deviceId);
  assert.deepEqual([...storage.setItem.mock.calls[0].arguments], ['deviceId', first.deviceId]);
  assert.deepEqual(await getLoginDevice(), first);
  assert.equal(storage.setItem.mock.callCount(), 1);
});

test('login preserves server guidance and maps update / credential errors to friendly messages', async () => {
  const { getLoginErrorMessage } = await loadLogin(() => {}, () => {});
  const httpError = (status, data) => ({ message: `Request failed with status code ${status}`, response: { status, data } });
  assert.match(getLoginErrorMessage(httpError(403, { code: 'APP_UPDATE_REQUIRED' })), /Update.*app/);
  assert.match(
    getLoginErrorMessage(httpError(401, { code: 'TEMPORARY_PASSWORD_EXPIRED', message: 'Ask an administrator to reset it.' })),
    /administrator to reset/,
  );
  assert.equal(getLoginErrorMessage(httpError(401)), 'Invalid company number or password.');
  assert.equal(getLoginErrorMessage(httpError(403)), 'This account is not permitted to log in.');
  assert.equal(getLoginErrorMessage(httpError(403, { message: 'Awaiting approval' })), 'Awaiting approval');
  assert.equal(
    getLoginErrorMessage(httpError(403, { code: 'DEVICE_NOT_AUTHORIZED', message: 'Server guidance' })),
    'Server guidance',
  );
});

test('API requests identify the caller as the APK', async () => {
  let sent;
  const { apiService } = await loadService('api', {
    axios: {
      default: {
        post: async (_url, _data, config) => {
          sent = config.headers;
          return { data: { token: 'mock-token' } };
        },
        interceptors: { response: { use() {} } },
      },
    },
    './sessionStorage': { readStoredToken: async () => null },
  }, { process: { env: {} } });
  await apiService.post('/auth/mobile-login', {});
  assert.equal(sent['x-crm-client'], 'apk');
});

test('POST and PUT retain HTTP status, server code and the existing message', async () => {
  let failure;
  const reject = async () => { throw failure; };
  const { apiService } = await loadService('api', {
    axios: { default: { post: reject, put: reject, interceptors: { response: { use() {} } } } },
    './sessionStorage': { readStoredToken: async () => null },
    'react-native': { Platform: { OS: 'android' } },
  }, { process: { env: {} }, window: { location: { hostname: 'localhost' } } });

  for (const code of ['DEVICE_NOT_AUTHORIZED', 'APP_UPDATE_REQUIRED']) {
    failure = { code: 'ERR_BAD_REQUEST', response: { status: 403, data: { code, message: 'Server guidance' } } };
    await assert.rejects(apiService.post('/auth/login', {}), {
      message: 'Server guidance', status: 403, code, response: failure.response,
    });
  }

  failure = { message: 'Request failed', response: { status: 403, data: { code: 'APP_UPDATE_REQUIRED' } } };
  await assert.rejects(apiService.post('/auth/login', {}), (error) => error === failure);
  await assert.rejects(apiService.put('/mock', {}), (error) => error === failure);

  failure = { response: { status: 409, data: { code: 'CONFLICT', error: 'Conflict' } } };
  await assert.rejects(apiService.put('/mock', {}), { message: 'Conflict', status: 409, code: 'CONFLICT' });

  for (const method of ['post', 'put']) {
    failure = Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' });
    await assert.rejects(apiService[method]('/mock', {}), (error) => {
      assert.equal(error, failure);
      assert.match(error.message, /Cannot connect to production API/);
      return true;
    });
  }
});
