import AsyncStorage from '@react-native-async-storage/async-storage';

const credentialKeys = ['authToken', 'userData'];
let version = 0;
let refreshVersion = 0;
let pendingLogin: number | undefined;
let storageQueue = Promise.resolve();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = storageQueue.then(operation);
  storageQueue = result.then(() => undefined, () => undefined);
  return result;
}

function readPair() {
  return Promise.all(credentialKeys.map((key) => AsyncStorage.getItem(key)));
}

export function readStoredToken() {
  const revision = version;
  return serialize(async () => {
    if (!isCurrentSession(revision)) return null;
    const token = await AsyncStorage.getItem('authToken');
    return isCurrentSession(revision) ? token : null;
  });
}

export function isCurrentSession(revision: number) {
  return revision === version;
}

export function readCredentials() {
  const revision = version;
  return serialize(async () => {
    if (!isCurrentSession(revision) || pendingLogin !== undefined) return null;
    const [token, userData] = await readPair();
    if (!isCurrentSession(revision) || !token || !userData) return null;
    return { revision, refresh: ++refreshVersion, token, userData };
  });
}

export function commitRestoredUser(
  credentials: { revision: number; refresh: number },
  userData: string | null,
  publish: () => void,
) {
  return serialize(async () => {
    const isCurrent = () => isCurrentSession(credentials.revision) && credentials.refresh === refreshVersion;
    if (!isCurrent()) return;
    if (userData !== null) await AsyncStorage.setItem('userData', userData);
    if (isCurrent()) publish();
  });
}

export async function commitLogin<T>(
  request: () => Promise<{ token: string; user: T }>,
  publish: (token: string, user: T) => void,
) {
  const revision = ++version;
  pendingLogin = revision;
  try {
    const { token, user } = await request();
    await serialize(async () => {
      if (!isCurrentSession(revision)) return;
      const previous = await readPair();
      if (!isCurrentSession(revision)) return;
      const userData = JSON.stringify(user);
      if (!userData) throw new Error('No user received from server');
      await AsyncStorage.multiSet([['authToken', token], ['userData', userData]]);
      if (!isCurrentSession(revision)) {
        // Undo a write superseded while it was in progress, before another operation reads it.
        for (const [index, key] of credentialKeys.entries()) {
          const value = previous[index];
          if (value == null) await AsyncStorage.removeItem(key);
          else await AsyncStorage.setItem(key, value);
        }
        return;
      }
      version += 1;
      publish(token, user);
    });
  } catch (error) {
    if (isCurrentSession(revision)) throw error;
  } finally {
    if (pendingLogin === revision) pendingLogin = undefined;
  }
}

export function replaceStoredSession(token: string, user: unknown) {
  return serialize(async () => {
    await AsyncStorage.multiSet([
      ['authToken', token],
      ['userData', JSON.stringify(user)],
    ]);
  });
}

export function clearCredentials() {
  version += 1;
  pendingLogin = undefined;
  return serialize(async () => {
    const keys = [...credentialKeys, 'authUser', 'adminSessionBackup'];
    try {
      await AsyncStorage.multiRemove(keys);
    } catch {
      for (const key of keys) await AsyncStorage.removeItem(key);
    }
  });
}
