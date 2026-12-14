// Thin fetch wrapper for the Django REST backend (JWT auth via SimpleJWT).
const BASE = (import.meta.env.VITE_API_URL || 'http://localhost:8000').replace(/\/$/, '');

const TOKEN_KEY = 'nh_tokens';

export const tokens = {
  get() {
    try { return JSON.parse(localStorage.getItem(TOKEN_KEY)) || {}; } catch { return {}; }
  },
  set(t) { localStorage.setItem(TOKEN_KEY, JSON.stringify(t)); },
  clear() { localStorage.removeItem(TOKEN_KEY); },
};

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

function errorMessage(data, status) {
  if (!data) return `Request failed (${status})`;
  if (typeof data === 'string') return data;
  if (data.detail) return data.detail;
  if (data.error) return data.error;
  // DRF field errors: { field: ["msg"] }
  const first = Object.entries(data)[0];
  if (first) return `${first[0]}: ${[].concat(first[1]).join(' ')}`;
  return `Request failed (${status})`;
}

async function refreshAccess() {
  const { refresh } = tokens.get();
  if (!refresh) return false;
  const res = await fetch(`${BASE}/api/auth/refresh/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh }),
  });
  if (!res.ok) { tokens.clear(); return false; }
  const data = await res.json();
  tokens.set({ ...tokens.get(), access: data.access, ...(data.refresh ? { refresh: data.refresh } : {}) });
  return true;
}

export async function request(method, path, body, { retry = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  const { access } = tokens.get();
  if (access) headers.Authorization = `Bearer ${access}`;

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  if (res.status === 401 && retry && tokens.get().refresh) {
    if (await refreshAccess()) return request(method, path, body, { retry: false });
  }

  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) throw new ApiError(errorMessage(data, res.status), res.status, data);
  return data;
}

/** Wake the free Render instance early (it sleeps when idle), so login doesn't wait as long. */
export function warmUp() {
  fetch(`${BASE}/`, { method: 'GET' }).catch(() => {});
}
