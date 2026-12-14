# NotifyHub: Notification System (Frontend)

React (Vite) frontend for the Starclinch notification-system assignment. Deploys to **Vercel**; talks to a **Django REST** backend on **Render**.

- **Website** (`/`, `/login`, `/register`, `/forgot-password`): users log in and log out, place a demo order, and enable browser push. These actions fire triggers.
- **Admin → Notification Settings** (`/admin`): one table. Rows are triggers, columns are WhatsApp / Email / Web Push. From each cell you can **create, edit, turn on/off, test send**, and for WhatsApp **sync** the Meta approval status. You can also add, rename, disable and delete triggers, and run the inactivity check on demand.
- **Admin → Logs** (`/admin/logs`): every delivery attempt with its status.

## Run locally

```bash
npm install
cp .env.example .env.local   # edit values
npm run dev                   # http://localhost:5173
```

| Env var | Meaning |
|---|---|
| `VITE_API_URL` | Django base URL, no trailing slash (e.g. `https://notify-api.onrender.com`) |
| `VITE_USE_MOCK` | `true` = in-browser fake backend (localStorage), `false` = real Django API |
| `VITE_ONESIGNAL_APP_ID` | OneSignal Web app ID (public). The REST API key stays in the **backend** only. |

**Mock mode** lets you click through everything without a backend. Mock admin: `admin@demo.com` / `admin123`. WhatsApp templates become APPROVED on first Sync, and Web Push shows a real browser notification if you allowed notifications.

## Deploy on Vercel

1. Import the repo in Vercel. Framework: **Vite**, root: `frontend/` (if monorepo).
2. Set env vars `VITE_API_URL`, `VITE_USE_MOCK=false`, `VITE_ONESIGNAL_APP_ID`.
3. `vercel.json` rewrites all routes to `index.html` (SPA) and leaves `/OneSignalSDKWorker.js` alone.
4. In OneSignal → Settings → Web, set the **Site URL** to the Vercel URL.
5. In Django, add the Vercel URL to `CORS_ALLOWED_ORIGINS`.

## Triggers

| Key | Fired by |
|---|---|
| `login` | backend, inside `POST /api/auth/login/` (and after register) |
| `logout` | backend, inside `POST /api/auth/logout/` |
| `password_reset` | backend, inside `POST /api/auth/password-reset/` |
| `order_placed` (and any custom trigger) | website button → `POST /api/events/fire/` |
| `inactive_1d`, `inactive_1w` | backend scheduled job comparing `last_seen` (Render Cron), or the admin's "Run inactivity check" button |

The frontend calls `POST /api/auth/heartbeat/` on every app load so the backend can track `last_seen`.

---

## API contract (what the Django backend must expose)

Auth: SimpleJWT. Send `Authorization: Bearer <access>`. On 401 the client calls `/api/auth/refresh/` once and retries. Errors use DRF format (`{"detail": "..."}` or `{"field": ["msg"]}`). All paths end in `/`.

### User object
```json
{ "id": 1, "name": "Asha", "email": "a@x.com", "phone": "+919876543210",
  "is_admin": true, "push_subscription_id": "uuid-or-null" }
```

### Website / auth
| Method & path | Body | Returns |
|---|---|---|
| `POST /api/auth/register/` | `{name, email, phone, password}` | `{access, refresh, user}` |
| `POST /api/auth/login/` | `{email, password}` | `{access, refresh, user}`. **Fires `login`.** |
| `POST /api/auth/logout/` | `{refresh}` | `204`. **Fires `logout`**, blacklists refresh token |
| `POST /api/auth/refresh/` | `{refresh}` | `{access}` |
| `GET /api/auth/me/` | none | `user` |
| `PATCH /api/auth/me/` | any of `{name, phone, push_subscription_id}` | `user` |
| `POST /api/auth/heartbeat/` | `{}` | `{ok:true}` (sets `last_seen = now`) |
| `POST /api/auth/password-reset/` | `{email}` | `{detail}`. **Fires `password_reset`** (always 200) |
| `GET /api/events/triggers/` | none | `[{key, name, description}]` (active triggers only) |
| `POST /api/events/fire/` | `{trigger_key, context?}` | `{results: [{channel, status, detail}]}` |

### Admin (requires `is_admin` / `is_staff`)
| Method & path | Body | Returns |
|---|---|---|
| `GET /api/admin/triggers/` | none | `[Trigger]` with nested templates (see below) |
| `POST /api/admin/triggers/` | `{key, name, description}` | `Trigger` |
| `PATCH /api/admin/triggers/{id}/` | `{name?, description?, is_active?}` | `Trigger` |
| `DELETE /api/admin/triggers/{id}/` | none | `204` (cascade templates) |
| `POST /api/admin/templates/` | `Template` fields + `trigger` (id) + `channel` | `Template`. WhatsApp: also creates it on Meta, status `PENDING` |
| `PATCH /api/admin/templates/{id}/` | any fields, e.g. `{enabled:false}` | `Template` |
| `DELETE /api/admin/templates/{id}/` | none | `204` |
| `POST /api/admin/templates/{id}/test/` | `{to?}` (phone / email / subscription id; default = admin's own) | `{status, detail}`, or 400 with `detail` on provider error |
| `POST /api/admin/templates/{id}/sync/` | `{}` | `Template` (WhatsApp status refreshed from Meta) |
| `GET /api/admin/variables/` | none | `[{key, label, example}]` |
| `GET /api/admin/logs/` | none | `[{id, created_at, trigger_key, channel, recipient, status, detail, is_test}]` |
| `POST /api/admin/run-inactivity-check/` | `{}` | `{detail}` |

### Trigger
```json
{ "id": 1, "key": "login", "name": "Login", "description": "User signs in", "is_active": true,
  "templates": { "whatsapp": Template|null, "email": Template|null, "webpush": Template|null } }
```

### Template (one per trigger + channel)
Common: `id, trigger, channel ("whatsapp"|"email"|"webpush"), enabled, updated_at`

| Channel | Extra fields |
|---|---|
| `whatsapp` | `name` (Meta template name, `a-z0-9_`), `language` (`en_US`), `category` (`UTILITY`/`MARKETING`/`AUTHENTICATION`), `body` with `{{1}}, {{2}}`, `variables: [{position:1, source:"name"}]`, `status` (`PENDING`/`APPROVED`/`REJECTED`), `rejected_reason?` |
| `email` | `subject`, `body` (HTML), named placeholders like `{{name}}` |
| `webpush` | `title`, `body`, `url`, `platforms: {web:true, ios:false, android:false}` |

Variables available for mapping: `name, email, phone, trigger_name, time, site_url`.

Sending rule: a trigger sends on a channel only if the trigger is active, a template exists, the template is `enabled`, and for WhatsApp the status is `APPROVED`.

Web Push targeting: the frontend calls `OneSignal.login("notifyhub-user-<id>")` (OneSignal blocks bare ids like `1`), so the backend can send with `include_aliases: {"external_id": ["notifyhub-user-<id>"]}`, `target_channel: "push"`. It also stores `push_subscription_id` on the user (used for admin test sends).
