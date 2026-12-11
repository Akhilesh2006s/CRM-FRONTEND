import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const LOOKUP_TIMEOUT_MS = 1000;
const INSTALLATION_KEY = 'crm.installationCredential';

type WebCrypto = {
  getRandomValues: (bytes: Uint8Array) => Uint8Array;
  subtle: { digest: (algorithm: string, data: Uint8Array) => Promise<ArrayBuffer> };
};

function webCrypto(): WebCrypto {
  const cryptoRef = (globalThis as { crypto?: WebCrypto }).crypto;
  if (!cryptoRef?.getRandomValues || !cryptoRef.subtle?.digest) {
    throw new Error('Could not prepare a secure installation ID. Update the app or contact your CRM administrator.');
  }
  return cryptoRef;
}

async function readIosId() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Application.getIosIdForVendorAsync(),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), LOOKUP_TIMEOUT_MS);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

async function installationFingerprint(secret: string) {
  const bytes = new Uint8Array(secret.length);
  for (let i = 0; i < secret.length; i += 1) bytes[i] = secret.charCodeAt(i) & 0xff;
  const digest = await webCrypto().subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function installationCredential() {
  const existing = await SecureStore.getItemAsync(INSTALLATION_KEY);
  if (existing) return existing;
  const bytes = new Uint8Array(32);
  webCrypto().getRandomValues(bytes);
  const secret = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(INSTALLATION_KEY, secret);
  return secret;
}

export async function getLoginDevice() {
  const legacyDeviceId = await AsyncStorage.getItem('deviceId');
  if (Platform.OS === 'web') {
    // Preserve the existing Expo web login behavior.
    const deviceId = legacyDeviceId || `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    if (!legacyDeviceId) await AsyncStorage.setItem('deviceId', deviceId);
    return { deviceId, legacyDeviceId: deviceId };
  }

  for (const delay of [0, 150, 300]) {
    if (delay) await new Promise<void>((resolve) => setTimeout(resolve, delay));
    let id: string | null = null;
    try {
      id = Platform.OS === 'android'
        ? Application.getAndroidId()
        : await readIosId();
    } catch {
      // A native lookup can fail temporarily, including before the phone is unlocked.
    }
    if (id?.trim()) return { deviceId: `${Platform.OS}-${id.trim()}` };
  }

  try {
    return { installationCredential: await installationCredential() };
  } catch (error) {
    if (error instanceof Error && /secure installation ID/i.test(error.message)) throw error;
    throw new Error('Could not read this phone’s device ID. Unlock the phone and try again. If the issue persists, update the app or contact your CRM administrator.');
  }
}

export async function describeLoginDevice() {
  const device = await getLoginDevice();
  if ('installationCredential' in device && device.installationCredential) {
    const code = await installationFingerprint(device.installationCredential);
    return {
      device,
      hint: `Installation code: ${code}. Give this code to Admin, then enter the recovery code they give you.`,
    };
  }
  if (Platform.OS === 'web') return { device, hint: '' };
  return {
    device,
    hint: `Phone ID: ${device.deviceId}. Give this ID to Admin if you need a recovery code.`,
  };
}
