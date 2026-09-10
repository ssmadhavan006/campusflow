import axios from 'axios';

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  timeout: 15000,
});

let accessToken: string | null = null;

export const setAccessToken = (token: string | null) => {
  accessToken = token;
};

export const getAccessToken = () => accessToken;

/**
 * Builds a URL for a protected /uploads asset with the access token attached
 * as a query param, since browser-native <img>/<link> requests cannot send
 * an Authorization header.
 */
export const getUploadUrl = (relativePath: string) => {
  const token = accessToken ? `?token=${encodeURIComponent(accessToken)}` : '';
  return `/uploads/${relativePath}${token}`;
};

api.interceptors.request.use((config) => {
  if (accessToken && config.headers) {
    config.headers.Authorization = `Bearer ${accessToken}`;
  }
  return config;
}, (error) => {
  return Promise.reject(error);
});

let failedQueue: any[] = [];
let refreshPromise: Promise<string> | null = null;

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach((prom) => {
    if (error) {
      prom.reject(error);
    } else {
      prom.resolve(token);
    }
  });
  failedQueue = [];
};

/**
 * Auth endpoints intentionally return 401 as their normal failure response (wrong
 * password, no session yet, an already-rotated refresh token). Retrying those via
 * another refresh attempt is never correct: a failed login isn't fixed by refreshing
 * a session that doesn't exist, and it previously replaced the real "Invalid email or
 * password" message with the refresh call's own unrelated error.
 */
const AUTH_ENDPOINTS_NOT_RETRIED = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/google-login', '/auth/logout'];

const isAuthEndpoint = (url?: string) =>
  !!url && AUTH_ENDPOINTS_NOT_RETRIED.some((path) => url.includes(path));

/**
 * The single entry point for rotating the refresh-token cookie. Every caller — the
 * initial session restore on app mount and the response interceptor below — goes
 * through this function, and concurrent callers share one in-flight promise instead of
 * each firing their own `POST /auth/refresh`. Two overlapping requests presenting the
 * same refresh token is exactly what the backend's theft-detection treats as token
 * reuse, revoking every session for the user — this used to happen routinely because
 * React StrictMode double-invokes the mount effect that used to call `/auth/refresh`
 * directly, with no de-duplication.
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
  async (error) => {
    const originalRequest = error.config;

    if (error.response?.status === 401 && isAuthEndpoint(originalRequest?.url)) {
      return Promise.reject(error);
    }

    if (error.response?.status === 401 && !originalRequest._retry) {
      if (refreshPromise) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then((token) => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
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
        window.dispatchEvent(new Event('auth:unauthorized'));
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  }
);
