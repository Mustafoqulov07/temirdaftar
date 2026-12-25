import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:3000/api',
  withCredentials: true,
});

let currentToken: string | null = null;

// Token state-dan set qilish uchun (AuthContext-dan chaqiriladi)
export const setApiToken = (token: string | null) => {
  currentToken = token;
  // Token localStorage bilan sinxron saqlanadi — sahifa refresh bo'lganda ham ishlaydi
  if (token) {
    localStorage.setItem('token', token);
  } else {
    localStorage.removeItem('token');
  }
};

// So'rov yuborishda token header-ga qo'shish
api.interceptors.request.use(
  (config) => {
    if (currentToken) {
      config.headers.Authorization = `Bearer ${currentToken}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Bir vaqtda kelgan bir nechta 401 uchun bitta refresh so'rovi (rotation bilan mos)
let refreshPromise: Promise<string> | null = null;

async function refreshSessionToken(): Promise<string> {
  const baseURL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api';
  const response = await axios.post(
    `${baseURL}/auth/refresh`,
    {},
    { withCredentials: true }
  );
  const token = response.data?.token || response.data?.accessToken;
  if (!token) {
    throw new Error('Refresh javobida token yo‘q');
  }
  // setApiToken localStorage'ni ham yangilaydi
  setApiToken(token);
  return token;
}

function getRefreshedToken(): Promise<string> {
  if (!refreshPromise) {
    refreshPromise = refreshSessionToken().finally(() => {
      refreshPromise = null;
    });
  }
  return refreshPromise;
}

// 401 xatolar uchun refresh token logic
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const isAuthEndpoint = originalRequest?.url?.includes('/auth/login') ||
                          originalRequest?.url?.includes('/auth/refresh') ||
                          originalRequest?.url?.includes('/auth/register');
    const isBlocked = error.response?.data?.isBlocked;

    if (error.response && error.response.status === 401 && !isAuthEndpoint && !isBlocked && !originalRequest._retry) {
      originalRequest._retry = true;

      try {
        const token = await getRefreshedToken();
        originalRequest.headers.Authorization = `Bearer ${token}`;
        return api(originalRequest);
      } catch (refreshErr) {
        console.warn('Token refresh failed:', refreshErr);
        setApiToken(null);
        if (!window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
          window.location.href = '/login';
        }
        return Promise.reject(refreshErr);
      }
    }

    if (error.response && error.response.status === 401 && !isAuthEndpoint) {
      setApiToken(null);
      if (!window.location.pathname.includes('/login') && !window.location.pathname.includes('/register')) {
        window.location.href = '/login';
      }
    }

    return Promise.reject(error);
  }
);

export default api;
