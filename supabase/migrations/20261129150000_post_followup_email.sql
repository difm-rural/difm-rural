-- "Morning-after" email: the day after someone posts a job or a service
-- listing, one email thanking them, with how it's going and up to three tips
-- per item (content built by process-email-outbox from shared/postFeedback.ts
-- and shared/postFollowupEmail.ts).
--
-- * user_preferences.email_post_tips (default on): "Tips on my posts".
--   It's about the member's own post, not promotion, so it's on by default
--   with a one-tap opt-out (Account > Notifications).
-- * email_outbox gets a payload column; a 'post_followup' row carries its
--   items in payload and has no notification or campaign.
-- * post_followups records every item ever included, so an item is emailed
--   about at most once.
-- * queue_post_followup_emails() runs at 08:00 Pacific/Auckland and queues one
--   email per member for items created the previous NZ calendar day that are
--   still open (jobs) or live (listings).
-- There is no global transactional-email kill switch in this schema (only
-- seasonal_reminder_settings.email_enabled, which is for seasonal campaigns),
-- so the member's own setting is the gate.
begin;

alter table public.user_preferences
  add column if not exists email_post_tips boolean not null default true;

alter table public.email_outbox
  add column if not exists payload jsonb;

alter table public.email_outbox
  drop constraint if exists email_outbox_source_check;
alter table public.email_outbox
  add constraint email_outbox_source_check
  check (
    num_nonnulls(notification_id, campaign_id) = 1
    or (email_type = 'post_followup' and notification_id is null and campaign_id is null and payload is not null)
  );

create table if not exists public.post_followups (
  item_type text not null check (item_type in ('job', 'service')),
  item_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (item_type, item_id)
);
create index if not exists post_followups_user_idx on public.post_followups (user_id, sent_at desc);

alter table public.post_followups enable row level security;
revoke all on public.post_followups from anon, authenticated;
grant all on public.post_followups to service_role;

-- Queue the morning-after emails. Cron calls this at 19:00 and 20:00 UTC; it
-- only acts when it is 08:00 in Auckland (so 8am all year, NZST and NZDT).
-- p_force skips the hour check (testing / a manual run). Returns emails queued.
create or replace function public.queue_post_followup_emails(p_force boolean default false)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_local timestamp := now() at time zone 'Pacific/Auckland';
  v_from timestamptz := ((v_local::date - 1)::timestamp) at time zone 'Pacific/Auckland';
  v_to   timestamptz := (v_local::date::timestamp) at time zone 'Pacific/Auckland';
  v_queued integer := 0;
begin
  if not p_force and extract(hour from v_local) <> 8 then
    return 0;
  end if;

  with items as (
    select 'job'::text as item_type, j.id as item_id, j.requester_id as user_id, j.created_at
      from public.jobs j
     where j.created_at >= v_from and j.created_at < v_to
       and j.status = 'open'
    union all
    select 'service', s.id, s.provider_id, s.created_at
      from public.services s
     where s.created_at >= v_from and s.created_at < v_to
       and s.is_active and s.closed_at is null
  ),
  eligible as (
    select i.*
      from items i
     where not exists (select 1 from public.post_followups f where f.item_type = i.item_type and f.item_id = i.item_id)
       and coalesce((select p.email_post_tips from public.user_preferences p where p.user_id = i.user_id), true)
       and exists (select 1 from auth.users u where u.id = i.user_id)
  ),
  marked as (
    insert into public.post_followups (item_type, item_id, user_id)
    select item_type, item_id, user_id from eligible
    on conflict do nothing
    returning item_type, item_id, user_id
  ),
  per_member as (
    select m.user_id,
           jsonb_build_object('items', jsonb_agg(jsonb_build_object('type', m.item_type, 'id', m.item_id)
             order by m.item_type, m.item_id)) as payload
      from marked m
     group by m.user_id
  ),
  queued as (
    insert into public.email_outbox (user_id, email_type, payload, scheduled_for)
    select user_id, 'post_followup', payload, now() from per_member
    returning 1
  )
  select count(*)::integer into v_queued from queued;

  return v_queued;
end;
$$;

revoke all on function public.queue_post_followup_emails(boolean) from public, anon, authenticated;

select cron.unschedule(jobid)
  from cron.job
 where jobname = 'queue-post-followup-emails';

select cron.schedule(
  'queue-post-followup-emails',
  '0 19,20 * * *',
  $$select public.queue_post_followup_emails();$$
);

commit;
