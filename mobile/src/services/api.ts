import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const API_BASE_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL) ||
  'https://temirdaftar-backend.onrender.com/api';

const CLIENT_PLATFORM = { 'X-Client-Platform': 'mobile' };

interface RequestOptions {
  method?: string;
  body?: any;
  headers?: Record<string, string>;
}

// 401 (sessiya tugashi) bo'lganda AuthContext logout qilishi uchun hook
type UnauthorizedHandler = () => void;
let onUnauthorized: UnauthorizedHandler | null = null;

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler;
}

let inMemoryAccessToken: string | null = null;

async function getToken(): Promise<string | null> {
  if (inMemoryAccessToken) return inMemoryAccessToken;

  // Migrate an access token left by an older app version, then remove it from
  // persistent storage. Access tokens are intentionally kept in memory only.
  const legacy = await AsyncStorage.getItem('token');
  if (legacy) {
    inMemoryAccessToken = legacy;
    await AsyncStorage.removeItem('token');
    return legacy;
  }

  return null;
}

const REFRESH_TOKEN_KEY = 'refreshToken';

async function migrateLegacyRefreshToken(): Promise<string | null> {
  // One-time migration from the old AsyncStorage location. The legacy value is
  // removed only after SecureStore accepts it, so a failed migration can retry.
  const legacy = await AsyncStorage.getItem(REFRESH_TOKEN_KEY);
  if (!legacy) return null;

  try {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, legacy);
    await AsyncStorage.removeItem(REFRESH_TOKEN_KEY);
    return legacy;
  } catch {
    return legacy;
  }
}

export async function getRefreshToken(): Promise<string | null> {
  try {
    const secure = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
    if (secure) return secure;
  } catch {
    // Fall back to AsyncStorage when SecureStore is unavailable (for example web).
  }

  return migrateLegacyRefreshToken();
}

async function saveTokens(accessToken: string, refreshToken?: string | null) {
  inMemoryAccessToken = accessToken;

  if (refreshToken) {
    try {
      await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
      await AsyncStorage.removeItem(REFRESH_TOKEN_KEY);
    } catch {
      await AsyncStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
    }
  }
}

async function clearAuth() {
  inMemoryAccessToken = null;
  await AsyncStorage.multiRemove(['user', 'store']);
  await AsyncStorage.removeItem(REFRESH_TOKEN_KEY);
  await AsyncStorage.removeItem('token');
  try {
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    // Ignore SecureStore cleanup errors; AsyncStorage cleanup already happened.
  }
}

let refreshInFlight: Promise<string | null> | null = null;

async function requestNewAccessToken(): Promise<string | null> {
  const refreshToken = await getRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...CLIENT_PLATFORM },
      body: JSON.stringify({ refreshToken }),
    });

    if (!res.ok) {
      await clearAuth();
      return null;
    }

    const data = await res.json().catch(() => null);
    const newAccessToken = data?.accessToken || data?.token;
    if (!newAccessToken) {
      await clearAuth();
      return null;
    }
    // Native avoids browser CORS, so it reads the rotated token from the header.
    // Fallback to body supports servers deployed before the header change.
    const newRefreshToken = res.headers.get('x-refresh-token') || data?.refreshToken;
    await saveTokens(newAccessToken, newRefreshToken);
    return newAccessToken;
  } catch {
    return null;
  }
}

// Token saqlangan refresh token orqali yangi access token olish.
// Bir vaqtda kelgan bir nechta 401 uchun bitta refresh so'rovi yuboriladi.
async function refreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = requestNewAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function apiRequest<T = any>(
  endpoint: string,
  options: RequestOptions = {},
  isRetry = false
): Promise<T> {
  const { method = 'GET', body, headers = {} } = options;

  const token = await getToken();

  const requestHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...CLIENT_PLATFORM,
    ...headers,
  };

  if (token) {
    requestHeaders['Authorization'] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE_URL}${endpoint}`, {
    method,
    headers: requestHeaders,
    body: body ? JSON.stringify(body) : undefined,
  });

  // Agar 401 bo'lsa va bu auth endpoint'i bo'lmasa — tokenni yangilab bir marta qayta urinamiz
  const isAuthEndpoint =
    endpoint.includes('/auth/login') ||
    endpoint.includes('/auth/refresh') ||
    endpoint.includes('/auth/register');

  if (res.status === 401 && !isAuthEndpoint && !isRetry) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      return apiRequest<T>(endpoint, options, true);
    }
    // Refresh ham ishlamadi — sessiya tugadi
    if (onUnauthorized) onUnauthorized();
  }

  const data = await res.json().catch(() => null);
  const mobileRefreshToken = res.headers.get('x-refresh-token');
  if (data && typeof data === 'object' && mobileRefreshToken) {
    data.refreshToken = mobileRefreshToken;
  }

  if (!res.ok) {
    const error: any = new Error(data?.message || `HTTP ${res.status}`);
    error.status = res.status;
    error.data = data;
    throw error;
  }

  return data as T;
}

export const api = {
  get: <T = any>(endpoint: string) => apiRequest<T>(endpoint),
  post: <T = any>(endpoint: string, body: any) =>
    apiRequest<T>(endpoint, { method: 'POST', body }),
  put: <T = any>(endpoint: string, body: any) =>
    apiRequest<T>(endpoint, { method: 'PUT', body }),
  patch: <T = any>(endpoint: string, body: any) =>
    apiRequest<T>(endpoint, { method: 'PATCH', body }),
  delete: <T = any>(endpoint: string) =>
    apiRequest<T>(endpoint, { method: 'DELETE' }),
};

export async function ensureAccessToken(): Promise<string | null> {
  const existing = await getToken();
  if (existing) return existing;
  return refreshAccessToken();
}

export { clearAuth, saveTokens, getToken };
export default api;
