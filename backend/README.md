# NotifyHub: Notification System (Backend)

Django + Django REST Framework API for the Starclinch notification-system assignment. It stores triggers, templates, on/off toggles and WhatsApp variable mappings, and sends through:

| Channel | Provider (sandbox / free) | Code |
|---|---|---|
| WhatsApp | WhatsApp Cloud API: Meta test number + temporary token | `core/channels/whatsapp.py` |
| Email | **Brevo** (default), Postmark or Resend via `EMAIL_PROVIDER` | `core/channels/mail.py` |
| Web Push | OneSignal (web only, iOS/Android off) | `core/channels/webpush.py` |

The full API contract is in `../frontend/README.md`.

## How it works

- **Trigger** = a row (`login`, `logout`, `inactive_1d`, `inactive_1w`, `password_reset`, `order_placed`, plus any you add).
- **Template** = one cell (trigger × channel), unique per pair, with `enabled` on/off.
- **Firing** (`core/services.py`): `fire(key, user)` renders each enabled template with the user's data and sends it. Every attempt is written to `DeliveryLog`, and one failing channel never blocks the others.
  - `login` / `logout` / `password_reset` fire from the auth endpoints (in a background thread so the login response stays fast).
  - Other triggers fire via `POST /api/events/fire/` from the website.
  - `inactive_1d` / `inactive_1w` fire from `run_inactivity_check()`, at most once per absence. The heartbeat or a login resets it.
- **WhatsApp templates are created on Meta from the admin panel.** Saving submits to `/{WABA_ID}/message_templates`. **Sync** reads the status back (PENDING → APPROVED/REJECTED). Editing the body calls Meta's edit API and goes back to PENDING. Renaming submits a new template. Only APPROVED templates are sent. Variables `{{1}}, {{2}}` map to user fields (`name`, `email`, `phone`, `trigger_name`, `time`, `site_url`).
- Email and push use named placeholders such as `{{name}}`.
- Web Push targets the user by OneSignal `external_id` = our user id. The frontend calls `OneSignal.login(user.id)`. Test sends can target a subscription id directly.

## Run locally

```bash
python -m venv .venv
.venv\Scripts\activate            # Windows  (source .venv/bin/activate on mac/linux)
pip install -r requirements.txt
copy .env.example .env            # fill in keys
python manage.py migrate
python manage.py seed             # default triggers + admin from ADMIN_EMAIL / ADMIN_PASSWORD
python manage.py runserver 8000
```

Without `DATABASE_URL` it uses SQLite. Django admin (raw tables) is at `/admin/`.

## Env vars

| Var | Notes |
|---|---|
| `DJANGO_SECRET_KEY`, `DEBUG`, `ALLOWED_HOSTS` | standard Django |
| `DATABASE_URL` | Postgres URL on Render |
| `CORS_ALLOWED_ORIGINS` | the Vercel URL, comma-separated |
| `FRONTEND_URL` | used for `{{site_url}}` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`, `ADMIN_PHONE` | admin user created by `seed` |
| `WHATSAPP_ACCESS_TOKEN`, `PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID`, `WHATSAPP_API_VERSION` | Meta → WhatsApp → API Setup |
| `EMAIL_PROVIDER` | `brevo` \| `postmark` \| `resend` |
| `EMAIL_FROM`, `EMAIL_FROM_NAME` | verified sender |
| `BREVO_API_KEY` / `POSTMARKAPP_TOKEN` / `RESEND_API_KEY` | the one for your provider |
| `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` | OneSignal → Settings → Keys & IDs |
| `CRON_SECRET` | protects `/api/cron/inactivity/` |

Never commit `.env`.

## Deploy on Render

1. Push the repo to GitHub. In Render choose **New → Blueprint** and pick the repo. `render.yaml` (repo root) creates the web service (root `backend/`) and a free Postgres.
2. Fill in the env vars marked `sync: false` in the Render dashboard.
3. The build runs `build.sh`: install, collectstatic, migrate, seed.
4. **Inactivity schedule:** Render cron jobs are paid, so use a free external cron such as cron-job.org. Have it call `https://<api>.onrender.com/api/cron/inactivity/?key=<CRON_SECRET>` every hour. For the demo there's also the admin button "Run inactivity check".
5. The free Render plan sleeps after 15 minutes idle. Open the API URL once before recording the demo.

## Sandbox gotchas

- The Meta temporary token expires in about 24 hours. Test/Sync then fail with "token expired". Generate a new one and update `WHATSAPP_ACCESS_TOKEN` (locally in `.env`, on Render in Environment).
- The test number only delivers to phone numbers added as recipients in API Setup.
- Meta rejects templates that start or end with a variable, and names must be `a-z0-9_`. A deleted template name can't be reused for 30 days.
- Business-initiated WhatsApp messages must be templates, which is why each WhatsApp cell is a Meta template, not free text.
