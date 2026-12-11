import { apiService } from './api';
import { getLoginDevice } from './loginDevice';

export async function submitLogin(mobile: string, password: string, recoveryCode?: string) {
  const device = await getLoginDevice();
  const code = recoveryCode?.trim();
  return apiService.post('/auth/mobile-login', {
    mobile: String(mobile || '').trim(),
    password: String(password || '').trim(),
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

  if (code === 'APP_UPDATE_REQUIRED') {
    return 'Update the Viswam CRM app to the latest version, then try signing in again.';
  }
  if (code === 'TEMPORARY_PASSWORD_EXPIRED') {
    return response?.data?.message
      || 'This temporary password has expired. Ask an administrator to reset it.';
  }
  const serverMessage = response?.data?.message || response?.data?.error;
  if (typeof serverMessage === 'string' && serverMessage) return serverMessage;
  if (status === 401) return 'Invalid company number or password.';
  if (status === 403) return 'This account is not permitted to log in.';
  return failure?.message || 'Login failed. Please try again.';
}
