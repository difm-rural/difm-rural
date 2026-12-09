-- Fence-job test (10 Dec): "Payment received" left almost no trace. The
-- requester got one in-app notice (deleted again on undo), there was no chat
-- line and no history, and undo told nobody.
--
-- Now, on every mark and undo by the accepted provider:
--   * a job_history row (job, actor, event, timestamp), readable by the requester
--     and the accepted provider only;
--   * a status line in the job chat from the actor: 'Payment marked received ✓'
--     / 'Payment received undone'. The app and website render it as "Payment
--     marked received by <name> · 10 Dec, 2:14 pm" (shared/chatEvents.ts).
--     is_job_event_line covers both, so they never also send "New message";
--   * a notification to the requester: payment_received (as before) or the new
--     payment_received_undone. Undo still withdraws an unread payment_received.
-- Who may mark it is unchanged from 20261206090000_water_test_4.sql: the
-- accepted provider, once the job is complete.

begin;

-- ── 1. Job history ────────────────────────────────────────────────────────
create table if not exists public.job_history (
  id uuid primary key default gen_random_uuid(),
  job_id uuid not null references public.jobs(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event text not null check (event in ('payment_received', 'payment_received_undone')),
  created_at timestamptz not null default now()
);
create index if not exists job_history_job_idx on public.job_history (job_id, created_at desc);
alter table public.job_history enable row level security;
revoke all on public.job_history from public, anon, authenticated;
grant select on public.job_history to authenticated;
drop policy if exists job_history_participants_read on public.job_history;
create policy job_history_participants_read on public.job_history for select to authenticated
  using (public.job_owner_id(job_id) = (select auth.uid()) or public.is_accepted_provider(job_id));

-- ── 2. The new chat lines are status lines, not messages ──────────────────
create or replace function public.is_job_event_line(p_content text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_content, '') like 'Confirmed: I''ll be there around %'
      or coalesce(p_content, '') in ('Payment all taken care of ✓', 'Payment marked as not sorted yet', 'Job marked complete ✓',
                                     'Payment marked received ✓', 'Payment received undone')
      or coalesce(p_content, '') like 'Cancelled this job.%'
$$;

-- ── 3. mark_job_payment_sorted: history + chat line + notice both ways ────
create or replace function public.mark_job_payment_sorted(p_bid uuid, p_undo boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_actor uuid := auth.uid();
  v_job_id uuid;
  v_bid public.bids%rowtype;
  v_job public.jobs%rowtype;
  v_name text;
begin
  perform public.refuse_assistant_token();
  select job_id into v_job_id from public.bids where id = p_bid;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_job from public.jobs where id = v_job_id for share;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_bid from public.bids where id = p_bid and job_id = v_job_id for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_actor is null
     or v_bid.status is distinct from 'accepted'
     or v_actor is distinct from v_bid.provider_id then
    raise exception 'Only the provider who did the job can record payment.';
  end if;
  if v_job.status is distinct from 'completed' then
    raise exception 'Payment can be recorded once the job is complete.';
  end if;
  if v_bid.provider_id = v_job.requester_id
     or exists (
       select 1 from public.bids other
       where other.job_id = v_job.id and other.status = 'accepted' and other.id <> v_bid.id
     ) then
    raise exception 'This job does not have a valid winning offer.';
  end if;

  if coalesce(p_undo, false) = (v_bid.payment_sorted_at is null) then
    return;
  end if;

  v_name := coalesce(public.profile_display_name(v_actor), 'The provider');

  if p_undo then
    update public.bids set payment_sorted_at = null, payment_sorted_by = null where id = v_bid.id;
    delete from public.notifications
     where user_id = v_job.requester_id and type = 'payment_received' and not read
       and metadata->>'bid_id' = v_bid.id::text;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received_undone');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_job.requester_id, 'Payment received undone');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_job.requester_id, 'payment_received_undone',
      format('%s undid "payment received" for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  else
    update public.bids set payment_sorted_at = now(), payment_sorted_by = v_actor where id = v_bid.id;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_job.requester_id, 'Payment marked received ✓');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_job.requester_id, 'payment_received',
      format('%s marked payment received for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  end if;
end;
$function$;

commit;
