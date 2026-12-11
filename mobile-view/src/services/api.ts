import axios from 'axios';
import { readStoredToken } from './sessionStorage';

/** Same production host as `navbar-landing/lib/api.ts` */
export const PROD_API_URL = 'https://api.vedutech.com/api';

const LOCAL_API_URL = 'http://localhost:5001/api';

export function useLocalBackend(): boolean {
  return process.env.EXPO_PUBLIC_USE_PRODUCTION === 'false';
}

function localApiUrl(value: string | undefined): string {
  // Require an unambiguous loopback or private LAN destination in explicit local mode.
  const match = /^(https?:\/\/(localhost|\[::1\]|(?:\d{1,3}\.){3}\d{1,3})(?::(\d{1,5}))?)(?:\/api)?\/?$/i.exec(value?.trim() ?? '');
  if (match) {
    const [, origin, hostname, port] = match;
    const octets = hostname.split('.').map(Number);
    const [first, second] = octets;
    const privateIp = octets.join('.') === hostname && octets.every((octet) => octet >= 0 && octet <= 255) &&
      (first === 127 || first === 10 || (first === 172 && second >= 16 && second <= 31) ||
        (first === 192 && second === 168));
    if ((!port || (Number(port) > 0 && Number(port) <= 65535)) &&
      (hostname.toLowerCase() === 'localhost' || hostname === '[::1]' || privateIp)) {
      return `${origin}/api`;
    }
  }
  throw new Error('Local API testing requires EXPO_PUBLIC_API_URL with a valid HTTP(S) loopback or private IPv4 address.');
}

function isLocalhostWeb() {
  try {
    if (typeof window === 'undefined' || !window.location) return false;
    const host = window.location.hostname;
    return host === 'localhost' || host === '127.0.0.1';
  } catch {
    return false;
  }
}

/**
 * API base URL (includes `/api` suffix).
 * Default: production Railway (same as web). Override with `EXPO_PUBLIC_API_URL`.
 * Explicit local dev requires `EXPO_PUBLIC_USE_PRODUCTION=false` and a local API URL.
 * Expo web on localhost uses the local backend so Cursor/browser login is not blocked by CORS.
 */
export const getApiUrl = (): string => {
  const envUrl = process.env.EXPO_PUBLIC_API_URL;
  if (useLocalBackend()) {
    return localApiUrl(envUrl);
  }

  if (isLocalhostWeb()) {
    return LOCAL_API_URL;
  }

  if (envUrl) {
    const url = String(envUrl).trim().replace(/\/$/, '');
    return url.includes('/api') ? url : `${url}/api`;
  }

  return PROD_API_URL;
};

const API_BASE_URL = getApiUrl();

/** @deprecated Use getApiUrl() */
export const DEV_API_URL = API_BASE_URL;

/**
 * One login = one phone: when Admin resets the device or the login moves to a new phone,
 * the server answers DEVICE_SIGNED_OUT and this phone is logged out (AuthContext sets the handler).
 */
let onDeviceSignedOut: ((message: string, authorization?: string) => void) | null = null;
export function setDeviceSignedOutHandler(handler: ((message: string, authorization?: string) => void) | null) {
  onDeviceSignedOut = handler;
}
axios.interceptors.response.use(undefined, (error) => {
  const data = error?.response?.data;
  if (error?.response?.status === 401 && data?.code === 'DEVICE_SIGNED_OUT' && onDeviceSignedOut) {
    onDeviceSignedOut(
      String(data.message || 'You were signed out on this phone.'),
      error.config?.headers?.Authorization,
    );
  }
  return Promise.reject(error);
});

function withApiMessage(error: any, message: string) {
  return Object.assign(new Error(message), {
    response: error.response,
    status: error.response?.status ?? error.status,
    code: error.response?.data?.code ?? error.code,
  });
}

class ApiService {
  private baseURL: string;
  private token: string = '';

  constructor(baseURL: string) {
    this.baseURL = baseURL;
  }

  setToken(token: string) {
    this.token = token;
  }

  private async getHeaders() {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (this.token) {
      headers.Authorization = `Bearer ${this.token}`;
    }

    if (!this.token) {
      const storedToken = await readStoredToken();
      if (storedToken) {
        headers.Authorization = `Bearer ${storedToken}`;
      }
    }

    return headers;
  }

  private connectionErrorHint(): string {
    const local = this.baseURL.includes('localhost') || this.baseURL.includes('127.0.0.1');
    if (local || useLocalBackend()) {
      return `Cannot reach the local API at ${this.baseURL}. Make sure the backend is running (npm start in backend).`;
    }
    return `Cannot connect to production API (${this.baseURL}). Check internet connection and try again.`;
  }

  async get(endpoint: string, { timeout = 15000 }: { timeout?: number } = {}) {
    try {
      const headers = await this.getHeaders();
      const response = await axios.get(`${this.baseURL}${endpoint}`, {
        headers,
        timeout,
      });
      return response.data;
    } catch (error: any) {
      if (error.response) throw error;
      // The server was reached but did not answer in time: not a connection problem.
      if (error.code === 'ECONNABORTED' && error.message?.includes('timeout')) {
        throw new Error('The server is taking too long to respond. Pull down to try again.');
      }
      if (
        error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEDOUT' ||
        error.message?.includes('Network Error') ||
        error.message?.includes('timeout')
      ) {
        throw new Error(this.connectionErrorHint());
      }
      throw error;
    }
  }

  async post(endpoint: string, data: any) {
    try {
      const headers = await this.getHeaders();
      const response = await axios.post(`${this.baseURL}${endpoint}`, data, {
        headers,
        timeout: 30000,
      });
      return response.data;
    } catch (error: any) {
      if (error.response?.data?.message) {
        throw withApiMessage(error, error.response.data.message);
      }
      if (error.response) throw error;
      if (
        error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEDOUT' ||
        error.message?.includes('Network Error') ||
        error.message?.includes('timeout')
      ) {
        error.message = this.connectionErrorHint();
      }
      throw error;
    }
  }

  async put(endpoint: string, data: any) {
    try {
      const headers = await this.getHeaders();
      const response = await axios.put(`${this.baseURL}${endpoint}`, data, {
        headers,
        timeout: 30000,
      });
      return response.data;
    } catch (error: any) {
      if (error.response?.data?.message) {
        throw withApiMessage(error, error.response.data.message);
      }
      if (error.response?.data?.error) {
        throw withApiMessage(error, error.response.data.error);
      }
      if (error.response) throw error;
      if (
        error.code === 'ECONNREFUSED' ||
        error.code === 'ETIMEDOUT' ||
        error.message?.includes('Network Error') ||
        error.message?.includes('timeout')
      ) {
        error.message = this.connectionErrorHint();
      }
      throw error;
    }
  }

  async upload(endpoint: string, formData: FormData) {
    const headers = await this.getHeaders();
    delete (headers as Record<string, string>)['Content-Type'];
    const url = `${this.baseURL}${endpoint}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 60000);
    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: headers as Record<string, string>,
        body: formData,
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      const text = await response.text();
      if (!response.ok) {
        let message = `Upload failed (${response.status})`;
        try {
          const data = text ? JSON.parse(text) : {};
          if (data.message) message = data.message;
        } catch (_) {}
        throw new Error(message);
      }
      return text ? JSON.parse(text) : {};
    } catch (err: any) {
      clearTimeout(timeoutId);
      if (err.name === 'AbortError') {
        throw new Error('Upload timed out. Check your connection and try again.');
      }
      if (err.message?.includes('Upload failed')) throw err;
      if (
        err.message?.includes('Network request failed') ||
        err.message?.includes('Failed to fetch')
      ) {
        throw new Error(this.connectionErrorHint());
      }
      throw err;
    }
  }

  async delete(endpoint: string) {
    const headers = await this.getHeaders();
    const response = await axios.delete(`${this.baseURL}${endpoint}`, { headers });
    return response.data;
  }
}

export const apiService = new ApiService(API_BASE_URL);
export default ApiService;
