const SESSION_KEY = 'servecircle_session';
const CUSTOMER_SESSION_KEY = 'servecircle_customer_session';
const WORKER_SESSION_KEY = 'servecircle_worker_session';

export const isDemoToken = (token) =>
  typeof token === 'string' && (token.startsWith('demo-') || token.startsWith('demo_') || token.startsWith('local-'));

export const isTokenExpired = (token) => {
  if (!token) return true;
  if (isDemoToken(token)) return true; // Legacy local demo tokens are no longer valid

  try {
    const parts = token.split('.');
    if (parts.length !== 3) return false;
    const payload = JSON.parse(atob(parts[1]));
    if (!payload.exp) return false;
    return Date.now() >= payload.exp * 1000;
  } catch {
    return false;
  }
};

export const getSession = () => {
  let raw = localStorage.getItem(SESSION_KEY);
  let session = null;

  if (raw) {
    try {
      session = JSON.parse(raw);
    } catch {
      session = null;
    }
  }

  if (!session?.token) {
    const workerRaw = localStorage.getItem(WORKER_SESSION_KEY);
    if (workerRaw) {
      try {
        const workerParsed = JSON.parse(workerRaw);
        if (workerParsed?.token && workerParsed?.user?.role === 'worker') {
          session = workerParsed;
        }
      } catch {
        // ignore
      }
    }
  }

  if (!session?.token || !session?.user?.role) return null;

  if (isTokenExpired(session.token)) {
    clearSession();
    return null;
  }

  return session;
};

export const getCustomerSession = () => {
  const tryParse = (raw) => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed?.token && parsed?.user?.role === 'customer' && !isTokenExpired(parsed.token)) {
        return parsed;
      }
    } catch {}
    return null;
  };
  return tryParse(localStorage.getItem(CUSTOMER_SESSION_KEY)) || tryParse(localStorage.getItem(SESSION_KEY));
};

export const saveSession = (session) => {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  if (session?.user?.role === 'worker') {
    localStorage.setItem(WORKER_SESSION_KEY, JSON.stringify(session));
  } else if (session?.user?.role === 'customer') {
    localStorage.setItem(CUSTOMER_SESSION_KEY, JSON.stringify(session));
  }
};

export const clearSession = () => {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(CUSTOMER_SESSION_KEY);
  localStorage.removeItem(WORKER_SESSION_KEY);
};

const API_BASE_URL = (import.meta.env?.VITE_API_URL || '').trim().replace(/\/+$/, '');

export const resolveApiUrl = (path) => {
  if (!API_BASE_URL || /^https?:\/\//i.test(path)) {
    return path;
  }
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
};

export const requestApi = async (path, options = {}) => {
  const session = getSession();
  const token = options.token || session?.token;
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(resolveApiUrl(path), {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detailMsg = Array.isArray(data.details) && data.details.length > 0
      ? data.details.map((d) => d.message).filter(Boolean).join(', ')
      : '';
    const fallbackMsg =
      res.status >= 500 && !data.error
        ? 'Backend API server is not reachable on port 5000. Start it with "npm run dev:server".'
        : `Request failed (${res.status})`;
    const message = detailMsg ? `${data.error || 'Error'}: ${detailMsg}` : (data.error || fallbackMsg);
    const err = new Error(message);
    err.status = res.status;
    err.code = data.code;
    err.details = data.details;
    if (res.status === 401 && token && !options.skipAuthClear) {
      clearSession();
    }
    throw err;
  }
  return data;
};

export const requestAuth = async (path, body) =>
  requestApi(path, { method: 'POST', body, skipAuthClear: true });

export const logoutSession = async () => {
  const session = getSession();
  if (session?.token) {
    try {
      await requestApi('/api/auth/logout', { method: 'POST', skipAuthClear: true });
    } catch {
      // ignore network/already-expired errors on logout
    }
  }
  clearSession();
};

export const roleHome = {
  customer: '/customer',
  worker: '/worker',
  manager: '/manager',
  admin: '/admin',
  b2b: '/b2b',
};
