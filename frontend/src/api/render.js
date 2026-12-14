// Template rendering helpers shared by the preview UI and the mock backend.
// Email & Web Push use named placeholders:   Hi {{name}}, you logged in at {{time}}
// WhatsApp uses Meta's positional ones:      Hi {{1}}, you logged in at {{2}}
//   with a variable mapping:                 [{ position: 1, source: 'name' }, { position: 2, source: 'time' }]

export const DEFAULT_VARIABLES = [
  { key: 'name', label: 'User name', example: 'Asha' },
  { key: 'email', label: 'User email', example: 'asha@example.com' },
  { key: 'phone', label: 'User phone', example: '+919876543210' },
  { key: 'trigger_name', label: 'Trigger name', example: 'Login' },
  { key: 'time', label: 'Event time', example: '14 Dec 2026, 10:30' },
  { key: 'site_url', label: 'Website URL', example: 'https://notifyhub.vercel.app' },
];

export function exampleContext(variables = DEFAULT_VARIABLES) {
  return Object.fromEntries(variables.map((v) => [v.key, v.example]));
}

export function renderNamed(text = '', ctx = {}) {
  return text.replace(/\{\{\s*([a-zA-Z_][\w.]*)\s*\}\}/g, (m, key) => (ctx[key] ?? m));
}

export function renderPositional(text = '', mapping = [], ctx = {}) {
  return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (m, pos) => {
    const map = mapping.find((v) => String(v.position) === pos);
    return map ? (ctx[map.source] ?? m) : m;
  });
}

/** Positions ({{1}}, {{2}}…) used in a WhatsApp body, sorted and unique. */
export function positionsIn(text = '') {
  const set = new Set([...text.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])));
  return [...set].sort((a, b) => a - b);
}

export function renderTemplate(tpl, ctx) {
  if (tpl.channel === 'whatsapp') return { body: renderPositional(tpl.body, tpl.variables, ctx) };
  if (tpl.channel === 'email') return { subject: renderNamed(tpl.subject, ctx), body: renderNamed(tpl.body, ctx) };
  return { title: renderNamed(tpl.title, ctx), body: renderNamed(tpl.body, ctx), url: renderNamed(tpl.url, ctx) };
}
