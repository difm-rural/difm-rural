# daily-digest

Sends each opted-in user one **daily summary push** — a concise, role-aware
roll-up of their jobs, services and bookings in flight. Reuses the same Expo
Push pipeline and `device_push_tokens` table as `send-push`.

- Opt-in: `user_preferences.daily_digest` (boolean, off by default). Toggled in
  the app at **Account → App → Daily summary**.
- Users with nothing in flight, or no registered device, are skipped (no empty
  pings).
- Push only — no email provider required. Remote push needs a real build
  (EAS dev/production); it does **not** arrive in Expo Go.

## One-time setup

### 1. Apply the migration (adds the opt-in column)
Run `supabase/migrations/20260626120000_daily_digest_pref.sql` (CLI `db push`,
or paste into the Supabase SQL editor).

### 2. Deploy the function + set its secret
```bash
supabase functions deploy daily-digest --no-verify-jwt
supabase secrets set DIGEST_CRON_SECRET=<a long random string>
```
(`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are injected automatically.)

### 3. Schedule it with pg_cron
`supabase/migrations/20270117101000_environment_cron_urls.sql` schedules
`daily-digest` at 19:00 UTC (about 7am NZST). The job reads the project URL and
cron secret from Vault, so the same migration works in every environment:

- `supabase_url` — `https://<project-ref>.supabase.co`
- `digest_cron_secret` — the same value as the function secret `DIGEST_CRON_SECRET`

Create those Vault secrets in each project before the job can succeed. Do not
put a project ref or the cron secret in `cron.job`.
