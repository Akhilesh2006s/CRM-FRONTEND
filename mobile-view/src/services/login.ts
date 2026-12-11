import { apiService } from './api';
import { getLoginDevice } from './loginDevice';

export async function submitLogin(mobile: string, password: string, recoveryCode?: string) {
  const device = await getLoginDevice();
  const code = recoveryCode?.trim();
  return apiService.post('/auth/login', {
    mobile,
    password,
    ...device,
    ...(code ? { recoveryCode: code } : {}),
  });
}

export function getLoginErrorMessage(error: unknown): string {
  const failure = error as {
    code?: string;
    message?: string;
    status?: number;
    response?: { status?: number; data?: { code?: string; message?: string; error?: string } };
  } | null | undefined;
  const { response } = failure ?? {};
  const code = response?.data?.code ?? failure?.code;
  const status = response?.status ?? failure?.status;

  if (code === 'DEVICE_NOT_AUTHORIZED') {
    return 'This account is registered on another phone. Ask Admin for a recovery code or a Device Reset to use this phone.';
  }
  if (code === 'RECOVERY_INVALID') {
    return 'This recovery code is not valid. Ask Admin for a new code.';
  }
  if (code === 'INSTALLATION_NOT_AUTHORIZED') {
    return 'This phone has no device ID. Give Admin the installation code, then enter the recovery code they give you.';
  }
  if (code === 'APP_UPDATE_REQUIRED') {
    return 'Update the Viswam CRM app to the latest version, then try signing in again.';
  }
  const serverMessage = response?.data?.message || response?.data?.error;
  if (typeof serverMessage === 'string' && serverMessage) return serverMessage;
  if (status === 401) return 'Invalid company number or password.';
  if (status === 403) return 'This account is not permitted to log in.';
  return failure?.message || 'Login failed. Please try again.';
}
