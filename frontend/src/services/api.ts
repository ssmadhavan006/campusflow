import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
});

export const publicApi = axios.create({
  baseURL: '/api',
  timeout: 15000,
});

export interface ApiErrorPayload {
  message?: string;
  errors?: { field: string; message: string }[];
}

export function getAxiosErrorInfo(error: unknown): { status?: number; data?: ApiErrorPayload } | null {
  if (!axios.isAxiosError<ApiErrorPayload>(error)) return null;
  return { status: error.response?.status, data: error.response?.data };
}

let accessToken: string | null = null;
let onUnauthorizedHandler: (() => void) | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getAccessToken = () => accessToken;

export const setUnauthorizedHandler = (handler: (() => void) | null) => {
  onUnauthorizedHandler = handler;
};

export const getUploadUrl = (relativePath: string) => `/uploads/${relativePath}`;

api.interceptors.request.use(
  (config) => {
    if (accessToken && config.headers) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

interface QueuedRequest {
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}

interface RetryableRequestConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

let failedQueue: QueuedRequest[] = [];
let refreshPromise: Promise<string> | null = null;

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error || !token) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

/**
 * Auth endpoints return 401 as their normal failure response (wrong password, no
 * session yet, rotated token); retrying them via /auth/refresh would overwrite the
 * real error message.
 */
const AUTH_ENDPOINTS_NOT_RETRIED = [
  '/auth/login',
  '/auth/register',
  '/auth/refresh',
  '/auth/google-login',
  '/auth/logout',
  '/auth/change-password',
  '/auth/forgot-password',
  '/auth/reset-password',
];

const isAuthEndpoint = (url?: string) =>
  Boolean(url && AUTH_ENDPOINTS_NOT_RETRIED.some((path) => url.includes(path)));

/**
 * Single entry point for rotating the refresh-token cookie. Concurrent callers share
 * one in-flight promise because two overlapping refresh requests trip backend token
 * reuse detection and revoke all sessions.
 */
export const refreshSession = (): Promise<string> => {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = axios
    .post('/api/auth/refresh', {}, { withCredentials: true })
    .then((response) => {
      const { accessToken: newToken } = response.data.data;
      setAccessToken(newToken);
      return newToken as string;
    })
    .finally(() => {
      refreshPromise = null;
    });

  return refreshPromise;
};

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryableRequestConfig | undefined;

    if (!originalRequest || (error.response?.status === 401 && isAuthEndpoint(originalRequest.url))) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (refreshPromise) {
        return new Promise<string>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        }).then((token) => {
          originalRequest.headers.Authorization = `Bearer ${token}`;
          return api(originalRequest);
        });
      }

      originalRequest._retry = true;

      try {
        const newToken = await refreshSession();
        originalRequest.headers.Authorization = `Bearer ${newToken}`;
        processQueue(null, newToken);
        return api(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        setAccessToken(null);
        onUnauthorizedHandler?.();
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
