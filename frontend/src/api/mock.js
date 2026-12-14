// In-browser fake backend (localStorage) so the UI can be built, demoed and tested
// before the Django API exists. Turn off with VITE_USE_MOCK=false.
import { ApiError } from './client';
import { DEFAULT_VARIABLES, renderTemplate } from './render';

const DB_KEY = 'nh_mock_db';
const SESSION_KEY = 'nh_mock_session';
const CHANNELS = ['whatsapp', 'email', 'webpush'];

const seed = () => ({
  seq: 100,
  users: [
    { id: 1, name: 'Admin', email: 'admin@demo.com', password: 'admin123', phone: '', is_admin: true, push_subscription_id: null, last_seen: new Date().toISOString() },
  ],
  triggers: [
    { id: 1, key: 'login', name: 'Login', description: 'User signs in on the website', is_active: true },
    { id: 2, key: 'logout', name: 'Logout', description: 'User signs out', is_active: true },
    { id: 3, key: 'inactive_1d', name: 'Not logged in for 1 day', description: 'User has not visited the website for 24 hours', is_active: true },
    { id: 4, key: 'inactive_1w', name: 'Not logged in for 1 week', description: 'User has not visited for 7 days', is_active: true },
    { id: 5, key: 'password_reset', name: 'Password reset', description: 'User asks to reset password', is_active: true },
    { id: 6, key: 'order_placed', name: 'Order placed', description: 'User completes a purchase', is_active: true },
  ],
  templates: [],
  logs: [],
});

const load = () => {
  try { return JSON.parse(localStorage.getItem(DB_KEY)) || seed(); } catch { return seed(); }
};
const save = (db) => localStorage.setItem(DB_KEY, JSON.stringify(db));
const delay = (v) => new Promise((r) => setTimeout(() => r(structuredClone(v)), 150));
const fail = (msg, status = 400) => { throw new ApiError(msg, status); };
const publicUser = ({ password, ...u }) => u; // eslint-disable-line no-unused-vars

function currentUser(db) {
  const id = Number(localStorage.getItem(SESSION_KEY));
  const u = db.users.find((x) => x.id === id);
  if (!u) fail('Not logged in', 401);
  return u;
}
function requireAdmin(db) {
  const u = currentUser(db);
  if (!u.is_admin) fail('Admin only', 403);
  return u;
}

function triggerView(db, t) {
  const templates = Object.fromEntries(CHANNELS.map((c) => [c, db.templates.find((x) => x.trigger === t.id && x.channel === c) || null]));
  return { ...t, templates };
}

function contextFor(user, trigger) {
  return {
    name: user.name, email: user.email, phone: user.phone,
    trigger_name: trigger.name,
    time: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }),
    site_url: window.location.origin,
  };
}

function deliver(db, tpl, trigger, user, { isTest, to } = {}) {
  const log = { id: ++db.seq, created_at: new Date().toISOString(), trigger_key: trigger.key, channel: tpl.channel, is_test: !!isTest, recipient: '', status: 'sent', detail: '' };
  const ctx = contextFor(user, trigger);
  const out = renderTemplate(tpl, ctx);

  if (tpl.channel === 'whatsapp') {
    log.recipient = to || user.phone;
    if (tpl.status !== 'APPROVED') Object.assign(log, { status: 'failed', detail: `Template status is ${tpl.status}; Meta only sends APPROVED templates. Click Sync.` });
    else if (!log.recipient) Object.assign(log, { status: 'skipped', detail: 'No phone number on user profile' });
    else log.detail = `[mock] WhatsApp → ${out.body}`;
  } else if (tpl.channel === 'email') {
    log.recipient = to || user.email;
    log.detail = `[mock] Subject: ${out.subject}`;
  } else {
    log.recipient = to || user.push_subscription_id || '';
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(out.title || 'Notification', { body: out.body }); // real browser pop-up, even in mock mode
      log.detail = `[mock] Shown in this browser: ${out.title}`;
    } else {
      Object.assign(log, { status: 'skipped', detail: 'Browser notifications not allowed. Click "Enable notifications" on the home page.' });
    }
  }
  db.logs.unshift(log);
  db.logs = db.logs.slice(0, 200);
  return log;
}

function fire(db, key, user) {
  const trigger = db.triggers.find((t) => t.key === key);
  if (!trigger) fail(`Unknown trigger "${key}"`, 404);
  if (!trigger.is_active) return [];
  return db.templates
    .filter((t) => t.trigger === trigger.id && t.enabled)
    .map((tpl) => { const l = deliver(db, tpl, trigger, user); return { channel: l.channel, status: l.status, detail: l.detail }; });
}

export const mockApi = {
  async register({ name, email, phone, password }) {
    const db = load();
    if (!email || !password) fail('email: This field is required.');
    if (db.users.some((u) => u.email.toLowerCase() === email.toLowerCase())) fail('email: A user with that email already exists.');
    const user = { id: ++db.seq, name, email, phone: phone || '', password, is_admin: false, push_subscription_id: null, last_seen: new Date().toISOString() };
    db.users.push(user);
    localStorage.setItem(SESSION_KEY, user.id);
    fire(db, 'login', user);
    save(db);
    return delay(publicUser(user));
  },
  async login(email, password) {
    const db = load();
    const user = db.users.find((u) => u.email.toLowerCase() === email.toLowerCase() && u.password === password);
    if (!user) fail('No active account found with the given credentials', 401);
    user.last_seen = new Date().toISOString();
    localStorage.setItem(SESSION_KEY, user.id);
    fire(db, 'login', user);
    save(db);
    return delay(publicUser(user));
  },
  async logout() {
    const db = load();
    try { fire(db, 'logout', currentUser(db)); save(db); } catch { /* already logged out */ }
    localStorage.removeItem(SESSION_KEY);
    return delay(null);
  },
  hasSession: () => Boolean(localStorage.getItem(SESSION_KEY)),
  async me() { return delay(publicUser(currentUser(load()))); },
  async updateMe(patch) {
    const db = load();
    const u = currentUser(db);
    ['name', 'phone', 'push_subscription_id'].forEach((k) => { if (k in patch) u[k] = patch[k]; });
    save(db);
    return delay(publicUser(u));
  },
  async heartbeat() {
    const db = load();
    currentUser(db).last_seen = new Date().toISOString();
    save(db);
    return delay({ ok: true });
  },
  async requestPasswordReset(email) {
    const db = load();
    const u = db.users.find((x) => x.email.toLowerCase() === email.toLowerCase());
    if (u) { fire(db, 'password_reset', u); save(db); }
    return delay({ detail: 'If that email exists, a reset link was sent.' });
  },
  async listEventTriggers() {
    const db = load();
    return delay(db.triggers.filter((t) => t.is_active).map(({ key, name, description }) => ({ key, name, description })));
  },
  async fireEvent(key) {
    const db = load();
    const results = fire(db, key, currentUser(db));
    save(db);
    return delay({ results });
  },

  // ---- admin ----
  async listTriggers() {
    const db = load(); requireAdmin(db);
    return delay(db.triggers.map((t) => triggerView(db, t)));
  },
  async createTrigger({ key, name, description }) {
    const db = load(); requireAdmin(db);
    if (!/^[a-z][a-z0-9_]*$/.test(key || '')) fail('key: Use lowercase letters, digits and underscores, e.g. order_placed');
    if (db.triggers.some((t) => t.key === key)) fail('key: trigger with this key already exists.');
    const t = { id: ++db.seq, key, name, description: description || '', is_active: true };
    db.triggers.push(t); save(db);
    return delay(triggerView(db, t));
  },
  async updateTrigger(id, patch) {
    const db = load(); requireAdmin(db);
    const t = db.triggers.find((x) => x.id === id) || fail('Not found', 404);
    Object.assign(t, patch); save(db);
    return delay(triggerView(db, t));
  },
  async deleteTrigger(id) {
    const db = load(); requireAdmin(db);
    db.triggers = db.triggers.filter((x) => x.id !== id);
    db.templates = db.templates.filter((x) => x.trigger !== id);
    save(db); return delay(null);
  },

  async createTemplate(data) {
    const db = load(); requireAdmin(db);
    if (db.templates.some((x) => x.trigger === data.trigger && x.channel === data.channel)) fail('A template already exists for this trigger and channel.');
    const tpl = { ...data, id: ++db.seq, enabled: data.enabled ?? true, updated_at: new Date().toISOString() };
    if (tpl.channel === 'whatsapp') tpl.status = 'PENDING'; // submitted to Meta for review
    db.templates.push(tpl); save(db);
    return delay(tpl);
  },
  async updateTemplate(id, patch) {
    const db = load(); requireAdmin(db);
    const tpl = db.templates.find((x) => x.id === id) || fail('Not found', 404);
    const contentChanged = ['body', 'name', 'category', 'language', 'variables'].some((k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(tpl[k]));
    Object.assign(tpl, patch, { updated_at: new Date().toISOString() });
    if (tpl.channel === 'whatsapp' && contentChanged) tpl.status = 'PENDING'; // edits are re-reviewed by Meta
    save(db); return delay(tpl);
  },
  async deleteTemplate(id) {
    const db = load(); requireAdmin(db);
    db.templates = db.templates.filter((x) => x.id !== id); save(db);
    return delay(null);
  },
  async testTemplate(id, to) {
    const db = load(); const admin = requireAdmin(db);
    const tpl = db.templates.find((x) => x.id === id) || fail('Not found', 404);
    const trigger = db.triggers.find((t) => t.id === tpl.trigger);
    const log = deliver(db, tpl, trigger, admin, { isTest: true, to });
    save(db);
    if (log.status !== 'sent') fail(log.detail);
    return delay({ status: log.status, detail: log.detail });
  },
  async syncTemplate(id) {
    const db = load(); requireAdmin(db);
    const tpl = db.templates.find((x) => x.id === id) || fail('Not found', 404);
    if (tpl.status === 'PENDING') tpl.status = 'APPROVED'; // mock: Meta approves on first sync
    save(db); return delay(tpl);
  },
  async listVariables() { return delay(DEFAULT_VARIABLES); },
  async listLogs() { const db = load(); requireAdmin(db); return delay(db.logs.slice(0, 100)); },
  async runInactivityCheck() {
    const db = load(); requireAdmin(db);
    const now = Date.now();
    let sent = 0;
    db.users.forEach((u) => {
      const days = (now - new Date(u.last_seen).getTime()) / 86400000;
      const key = days >= 7 ? 'inactive_1w' : days >= 1 ? 'inactive_1d' : null;
      if (key) sent += fire(db, key, u).length;
    });
    save(db);
    return delay({ detail: `Checked ${db.users.length} users, ${sent} notifications queued.` });
  },
};
