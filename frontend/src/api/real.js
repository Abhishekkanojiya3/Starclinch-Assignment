// Real backend: every call maps 1:1 to a Django endpoint (see README "API contract").
import { request, tokens } from './client';

export const realApi = {
  // ---- auth / website ----
  async register(payload) {
    const data = await request('POST', '/api/auth/register/', payload);
    tokens.set({ access: data.access, refresh: data.refresh });
    return data.user;
  },
  async login(email, password) {
    const data = await request('POST', '/api/auth/login/', { email, password });
    tokens.set({ access: data.access, refresh: data.refresh });
    return data.user;
  },
  async logout() {
    const { refresh } = tokens.get();
    try { await request('POST', '/api/auth/logout/', { refresh }); } finally { tokens.clear(); }
  },
  hasSession: () => Boolean(tokens.get().access),
  me: () => request('GET', '/api/auth/me/'),
  updateMe: (patch) => request('PATCH', '/api/auth/me/', patch),
  heartbeat: () => request('POST', '/api/auth/heartbeat/', {}),
  requestPasswordReset: (email) => request('POST', '/api/auth/password-reset/', { email }),
  listEventTriggers: () => request('GET', '/api/events/triggers/'),
  fireEvent: (trigger_key, context = {}) => request('POST', '/api/events/fire/', { trigger_key, context }),

  // ---- admin ----
  listTriggers: () => request('GET', '/api/admin/triggers/'),
  createTrigger: (t) => request('POST', '/api/admin/triggers/', t),
  updateTrigger: (id, patch) => request('PATCH', `/api/admin/triggers/${id}/`, patch),
  deleteTrigger: (id) => request('DELETE', `/api/admin/triggers/${id}/`),

  createTemplate: (t) => request('POST', '/api/admin/templates/', t),
  updateTemplate: (id, patch) => request('PATCH', `/api/admin/templates/${id}/`, patch),
  deleteTemplate: (id) => request('DELETE', `/api/admin/templates/${id}/`),
  testTemplate: (id, to) => request('POST', `/api/admin/templates/${id}/test/`, to ? { to } : {}),
  syncTemplate: (id) => request('POST', `/api/admin/templates/${id}/sync/`, {}),

  listVariables: () => request('GET', '/api/admin/variables/'),
  listLogs: () => request('GET', '/api/admin/logs/'),
  runInactivityCheck: () => request('POST', '/api/admin/run-inactivity-check/', {}),
};
