import { apiService } from './api';

export async function restoreSession<T extends { _id: string }>(cached: T): Promise<T | null> {
  try {
    const me = await apiService.get('/auth/me');
    return { ...cached, ...me, _id: me._id || cached._id };
  } catch (error) {
    const response = (error as { response?: { status?: number } } | null)?.response;
    if (response?.status === 401) return null;
    return cached;
  }
}
