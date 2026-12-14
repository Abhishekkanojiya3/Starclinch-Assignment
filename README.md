# NotifyHub: Notification System

An admin manages every notification from **one table** on the website: rows are **triggers** (login, logout, inactivity, …), columns are **channels** (WhatsApp, Email, Web Push), and each cell is one template. The admin can create, edit, switch on/off and test-send every template without opening the WhatsApp, email or push provider websites.

| | URL |
|---|---|
| **Website + admin panel** (React, Vercel) | https://starclinch-assignment-pearl.vercel.app |
| **API** (Django, Render) | https://notify-api-qnck.onrender.com |
| **In-app guide** | https://starclinch-assignment-pearl.vercel.app/help |
| **Walkthrough video** | https://drive.google.com/file/d/1rXgNfP4o-OZgVGBum9Ap-ltz41WQUMCr/view?usp=sharing |

> The API runs on Render's free plan and sleeps when idle. **The first request after a break can take up to a minute**; the login page says so while it waits.

---

## How to log in

| Who | How |
|---|---|
| **Admin (demo)** | **Email `dev@gmail.com` · Password `dev@1234`**. They are pre-filled on the live login page: just click **Log in**. You land on **Notification Settings**. |
| **Normal user** | Click **Create account** on the login page. Users see the website side (Home) only. |

The demo credentials come from `frontend/.env.production` (`VITE_DEMO_ADMIN_EMAIL` / `VITE_DEMO_ADMIN_PASSWORD`, production builds only). The admin account itself is `ADMIN_EMAIL` / `ADMIN_PASSWORD` on Render. To hide the demo login, empty those two values and redeploy.

## How to use it (5 minutes)

1. **Log in as admin**, then open **Home** and set up where *you* receive messages:
   - **Email:** your login email (check spam the first time).
   - **Web Push:** click **Enable notifications** → Allow (Chrome/Edge/Firefox, not incognito).
   - **WhatsApp:** save your number as `+91…`. In the sandbox it must be on the Meta app's test-recipient list (the project owner adds it in Meta → WhatsApp → API Setup → "To"). Also send **"hi"** from WhatsApp to **+1 555-647-8029** once (see "Sandbox notes").
2. **Notification Settings**: on the **Login** row, create the three templates and click **Test** in each cell (**Task A**).
   - WhatsApp: **Save** submits it to Meta, then click **Sync** until it shows **APPROVED**.
3. Repeat for a second row, e.g. **Logout** (**Task B**). Edit a template and toggle a channel off/on (**Task C**).
4. **Fire triggers for real:**
   - Log out and log in (Login / Logout).
   - Use *Forgot password?* (Password reset).
   - On Home, click *Place demo order* or *Fire now* for the inactivity triggers.
   - Admin can also click **Run inactivity check**.
5. **Logs** shows every delivery attempt with the provider's response.

## What was built

**Triggers:**

| Trigger | Fires when |
|---|---|
| `login` | user logs in (or registers) |
| `logout` | user logs out |
| `inactive_1d` | user not seen for 24 h (scheduled check) |
| `inactive_1w` | user not seen for 7 days (scheduled check) |
| `password_reset` | user requests a reset |
| `order_placed` | user completes a (demo) purchase |

Admins can add more triggers. The website fires them by key.

**Channels:**

| Channel | Service (sandbox / free) |
|---|---|
| WhatsApp | WhatsApp Cloud API: Meta test number, templates created and synced from the admin panel |
| Email | **Brevo** (free, 300/day). Postmark, Resend or SMTP also supported via `EMAIL_PROVIDER` |
| Web Push | **OneSignal** Web Push, browser only (iOS/Android off) |

**Rules:**
- A trigger sends on a channel only when the trigger is on, that cell has a template, and its toggle is on. Each attempt is logged, and one failing channel never blocks the others.
- **Variables:** `name`, `email`, `phone`, `trigger_name`, `time`, `site_url`. Email and push use `{{name}}`; WhatsApp uses Meta's `{{1}}`, `{{2}}` with a stored variable mapping.

## Sandbox notes

- **WhatsApp recipients:** Meta's test number delivers only to numbers on the test-recipient list (up to 5).
- **WhatsApp approval:**
  - Meta reviews every template. Click **Sync** to see the result.
  - Meta often moves login/logout texts to **Marketing**, which is fine. If it rejects one, save it under a new template name (Meta never lets a used name be reused).
  - Until a template is approved, the app sends the same text as a **plain WhatsApp message**. Meta allows that only within 24 h after the recipient messaged the test number, hence the "hi" step. Set `WHATSAPP_TEXT_FALLBACK=false` to disable.
- **WhatsApp token:** the access token from API Setup expires after 24 h. Extend it to about 60 days in Meta's Access Token Debugger, or use a System User token, and update `WHATSAPP_ACCESS_TOKEN` on Render.
- **Email:** messages from a `@gmail.com` sender through Brevo may land in spam.
- **Inactivity schedule:** point a free scheduler (e.g. cron-job.org) at `GET /api/cron/inactivity/?key=<CRON_SECRET>` hourly. For demos, use the admin **Run inactivity check** button.

## Environment variables

**Backend** (Render → notify-api → Environment; template in `backend/.env.example`):

| Variable | Purpose |
|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | admin account; created on deploy, and the password is re-applied on every deploy |
| `CORS_ALLOWED_ORIGINS`, `FRONTEND_URL` | the Vercel URL |
| `WHATSAPP_ACCESS_TOKEN`, `PHONE_NUMBER_ID`, `WHATSAPP_BUSINESS_ACCOUNT_ID` | Meta → WhatsApp → API Setup |
| `EMAIL_PROVIDER=brevo`, `EMAIL_FROM`, `BREVO_API_KEY` | Brevo |
| `ONESIGNAL_APP_ID`, `ONESIGNAL_REST_API_KEY` | OneSignal → Settings → Keys & IDs |
| `DJANGO_SECRET_KEY`, `CRON_SECRET`, `DATABASE_URL` | generated by `render.yaml` |
| `WHATSAPP_TEXT_FALLBACK` | optional, default `true` |

**Frontend** (Vercel → Settings → Environment Variables; template in `frontend/.env.example`):

| Variable | Purpose |
|---|---|
| `VITE_API_URL` | `https://notify-api-qnck.onrender.com` |
| `VITE_USE_MOCK` | `false` |
| `VITE_ONESIGNAL_APP_ID` | OneSignal App ID |
| `VITE_DEMO_ADMIN_EMAIL`, `VITE_DEMO_ADMIN_PASSWORD` | optional |

Never commit `.env` files. They are git-ignored.

## Run locally

```bash
# backend
cd backend
python -m venv .venv && .venv\Scripts\activate      # mac/linux: source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env                               # fill in keys
python manage.py migrate && python manage.py seed    # triggers + admin user
python manage.py runserver 8000

# frontend (new terminal)
cd frontend
npm install
copy .env.example .env.local                         # VITE_API_URL=http://localhost:8000
npm run dev                                          # http://localhost:5173
```

With `VITE_USE_MOCK=true` the frontend runs with a fake in-browser backend (admin `admin@demo.com` / `admin123`), with no keys needed.

## Deploy

- **Backend:** Render → **New → Blueprint** → this repo. `render.yaml` creates the web service (`backend/`) and a free Postgres; the build runs migrations and `seed`.
- **Frontend:** Vercel → import this repo with **Root Directory `frontend`** and the env vars above.
- After deploying, put the Vercel URL in:
  - Render's `CORS_ALLOWED_ORIGINS` and `FRONTEND_URL`;
  - OneSignal → Settings → Web → **Site URL**.

## Project layout

```
backend/   Django + DRF API: auth (JWT), triggers, templates, delivery logs, provider clients
  core/channels/whatsapp.py | mail.py | webpush.py   provider integrations
  core/services.py                                   trigger firing + delivery logging
frontend/  React (Vite): website, admin table, template editor, logs, help page
render.yaml  Render blueprint
```

More detail, including the full API contract: [frontend/README.md](frontend/README.md) and [backend/README.md](backend/README.md).

## Task D: in simple words

- **What is a trigger?** Anything on the website that should send a message. Examples: a user logs in, places an order, or hasn't visited for a week.
- **What are the three channels?** WhatsApp, Email and Web Push (browser notifications).
- **Why make templates in the admin panel instead of on Postmark/WhatsApp?**
  - Everything lives in one place.
  - Nobody needs provider logins.
  - Every new trigger follows the same steps.
  - The website code only fires a trigger name, while the admin controls the wording and the on/off switches.
- **What is Web Push?** A pop-up notification from the browser, which can appear even when the site isn't open, after the user clicks Allow. No mobile app is needed.
