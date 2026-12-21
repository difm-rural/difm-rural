-- Cron and push delivery must call this project's own Edge Functions.
-- The project URL and digest secret live in Vault so the same migration can
-- be applied to every environment. No project ref is stored in cron.job.
--
-- Per environment, create these Vault secrets before the jobs can succeed:
--   supabase_url          https://<project-ref>.supabase.co
--   digest_cron_secret    matches the daily-digest function DIGEST_CRON_SECRET
-- Existing secrets used here:
--   email_function_secret matches process-email-outbox EMAIL_FUNCTION_SECRET
--   service_role_key / push_webhook_secret for send-push
--
-- pg_cron, pg_net and Vault are already installed on Supabase. The disposable
-- assistant-access database stubs those schemas, so this migration does not
-- CREATE EXTENSION.

create or replace function public.supabase_project_url()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select nullif(rtrim(decrypted_secret, '/'), '')
    from vault.decrypted_secrets
   where name = 'supabase_url'
   limit 1
$$;
revoke all on function public.supabase_project_url() from public, anon, authenticated;

create or replace function public.notify_send_push()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := public.supabase_project_url() || '/functions/v1/send-push',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || coalesce(
        (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'), ''),
      'x-webhook-secret', coalesce(
        (select decrypted_secret from vault.decrypted_secrets where name = 'push_webhook_secret'), '')
    ),
    body := jsonb_build_object(
      'type', 'INSERT',
      'table', 'notifications',
      'schema', 'public',
      'record', to_jsonb(new)
    ),
    timeout_milliseconds := 5000
  );
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_send_push() from public, anon, authenticated;

select cron.unschedule(jobid) from cron.job where jobname in ('daily-digest', 'process-email-outbox');

select cron.schedule(
  'process-email-outbox',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := public.supabase_project_url() || '/functions/v1/process-email-outbox',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-email-secret', (
        select decrypted_secret from vault.decrypted_secrets where name = 'email_function_secret'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);

select cron.schedule(
  'daily-digest',
  '0 19 * * *',
  $$
  select net.http_post(
    url := public.supabase_project_url() || '/functions/v1/daily-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (
        select decrypted_secret from vault.decrypted_secrets where name = 'digest_cron_secret'
      )
    ),
    body := '{}'::jsonb
  );
  $$
);
