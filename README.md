# NotifyHub: Notification System (Starclinch assignment)

Admin manages WhatsApp, Email and Web Push notifications for website triggers from one table.

| Part | Tech | Host | Docs |
|---|---|---|---|
| `backend/` | Python, Django, DRF, SimpleJWT | Render (`render.yaml`) | [backend/README.md](backend/README.md) |
| `frontend/` | React (Vite) | Vercel | [frontend/README.md](frontend/README.md) |

- **Triggers built:** Login, Logout, Not logged in for 1 day, Not logged in for 1 week, Password reset, Order placed (admins can add more).
- **Providers:** WhatsApp Cloud API (Meta sandbox), Brevo email (free tier, any of Postmark/Resend/SMTP via `EMAIL_PROVIDER`), OneSignal Web Push.
- **Admin login:** the account from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (created by `python manage.py seed` on deploy) → **Notification Settings**.
- **Env vars:** see `backend/.env.example` and `frontend/.env.example`.
