-- E2E test (Dec 2026, Pat offering -> Rita booking): bookings lagged behind
-- jobs at the end of the work.
--
--   * Work date: completing a booking records the day the work was done
--     (bookings.work_done_on). The app and website prefill it (arrival day,
--     else the scheduled / delivery day, else today) and warn, like jobs, when
--     it is still ahead. Only the provider sets it, and only while completing;
--     a completion that doesn't send one (older app builds) gets today (NZ).
--   * Payment received, same as jobs (20261221090000): the provider marks it
--     once the booking is complete, or undoes it. Each mark / undo writes a
--     booking_history row, a chat status line ('Payment marked received ✓' /
--     'Payment received undone', shown as "Payment marked received by <name> ·
--     <when>") and a notice (in-app + push) to the requester. Undo withdraws an
--     unread "payment received" notice.
--   * booking_history: readable by the booking's two people only; written only
--     by these functions. Its detail column is there for later events.
--   * Who may mark it is ONE rule for jobs and bookings:
--     public.can_mark_payment_received (provider only for now; decision
--     pending). mark_job_payment_sorted is redefined to use it too, and both
--     send the line and notice to the other person, so widening the rule is a
--     one-line change here plus PAYMENT_RECEIVED_MARKERS in
--     shared/paymentAcknowledgement.ts.
--   * is_booking_payment_event also lists the arrival lines from
--     20261224090000, so these two migrations can land in either order.

begin;

-- ── 1. Columns ────────────────────────────────────────────────────────────
alter table public.bookings add column if not exists work_done_on date;
alter table public.bookings add column if not exists payment_received_at timestamptz;
alter table public.bookings add column if not exists payment_received_by uuid references public.profiles(id) on delete set null;

-- ── 2. Booking history ────────────────────────────────────────────────────
create table if not exists public.booking_history (
  id uuid primary key default gen_random_uuid(),
  booking_id uuid not null references public.bookings(id) on delete cascade,
  actor_id uuid references public.profiles(id) on delete set null,
  event text not null check (event in ('payment_received', 'payment_received_undone')),
  detail jsonb,
  created_at timestamptz not null default now()
);
create index if not exists booking_history_booking_idx on public.booking_history (booking_id, created_at desc);
alter table public.booking_history enable row level security;
revoke all on public.booking_history from public, anon, authenticated;
grant select on public.booking_history to authenticated;
drop policy if exists booking_history_participants_read on public.booking_history;
create policy booking_history_participants_read on public.booking_history for select to authenticated
  using (exists (
    select 1 from public.bookings b
     where b.id = booking_id
       and (select auth.uid()) in (b.requester_id, b.provider_id)));

-- ── 3. Who may write the new columns ──────────────────────────────────────
create or replace function public.guard_booking_completion_payment()
returns trigger language plpgsql set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_completing boolean := new.status = 'completed' and old.status is distinct from 'completed';
  v_today date := (now() at time zone 'Pacific/Auckland')::date;
begin
  if (new.payment_received_at is distinct from old.payment_received_at
      or new.payment_received_by is distinct from old.payment_received_by)
     and coalesce(current_setting('app.booking_payment_received', true), '') <> '1' then
    raise exception 'Use "Payment received" to change this';
  end if;

  if new.work_done_on is distinct from old.work_done_on and v_actor is not null
     and not (v_completing and v_actor = old.provider_id) then
    raise exception 'The work date is set by the provider when completing the booking';
  end if;

  if v_completing then
    new.work_done_on := coalesce(new.work_done_on, v_today);
    if new.work_done_on < (old.created_at at time zone 'Pacific/Auckland')::date - 1
       or new.work_done_on > v_today + 365 then
      raise exception 'Choose the day the work was done';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.guard_booking_completion_payment() from public, anon, authenticated;

drop trigger if exists bookings_guard_completion_payment on public.bookings;
create trigger bookings_guard_completion_payment before update on public.bookings
  for each row execute function public.guard_booking_completion_payment();

-- ── 4. Status lines (no "New message") ────────────────────────────────────
create or replace function public.is_booking_payment_event(p_content text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_content, '') like 'Payment details for this booking:%'
      or coalesce(p_content, '') = 'I''ve paid ✓'
      or coalesce(p_content, '') like 'Booking confirmed: delivery %'
      or coalesce(p_content, '') like 'Booking confirmed: % Scheduled for %'
      or coalesce(p_content, '') = 'Booking marked complete ✓'
      or coalesce(p_content, '') like 'Withdrew this booking request.%'
      or coalesce(p_content, '') like 'Asked to cancel this booking.%'
      or coalesce(p_content, '') = 'Confirmed the cancellation.'
      or coalesce(p_content, '') like 'Declined this booking request.%'
      or coalesce(p_content, '') like 'Arrival time set: around %'
      or coalesce(p_content, '') like 'Arrival time changed: around %'
      or coalesce(p_content, '') in ('Payment marked received ✓', 'Payment received undone')
$$;

-- ── 5. Payment received ───────────────────────────────────────────────────
-- The single "who may mark payment received" rule (jobs + bookings), once the
-- work is complete. Provider only for now.
create or replace function public.can_mark_payment_received(p_actor uuid, p_requester uuid, p_provider uuid)
returns boolean language sql immutable set search_path = public as $$
  select p_actor is not null and p_actor = p_provider
$$;
revoke all on function public.can_mark_payment_received(uuid, uuid, uuid) from public, anon;
grant execute on function public.can_mark_payment_received(uuid, uuid, uuid) to authenticated;

create or replace function public.mark_booking_payment_received(p_booking uuid, p_undo boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_name text;
  v_title text;
  v_other uuid;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found then raise exception 'This booking is unavailable.'; end if;
  if not public.can_mark_payment_received(v_actor, v_b.requester_id, v_b.provider_id) then
    raise exception 'Only the provider who did the work can record payment.';
  end if;
  if v_b.status is distinct from 'completed' then
    raise exception 'Payment can be recorded once the booking is complete.';
  end if;

  if coalesce(p_undo, false) = (v_b.payment_received_at is null) then
    return;
  end if;

  v_other := case when v_actor = v_b.requester_id then v_b.provider_id else v_b.requester_id end;
  v_name := coalesce(public.profile_display_name(v_actor), case when v_actor = v_b.requester_id then 'The requester' else 'The provider' end);
  v_title := coalesce(public.booking_display_title(v_b.id), 'your booking');
  perform set_config('app.booking_payment_received', '1', true);

  if p_undo then
    update public.bookings set payment_received_at = null, payment_received_by = null where id = v_b.id;
    delete from public.notifications
     where type = 'payment_received' and not read
       and metadata->>'booking_id' = v_b.id::text;
    insert into public.booking_history (booking_id, actor_id, event) values (v_b.id, v_actor, 'payment_received_undone');
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (v_b.id, v_actor, v_other, 'Payment received undone');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received_undone',
      format('%s undid "payment received" for "%s".', v_name, v_title),
      jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id, 'sender_id', v_actor));
  else
    update public.bookings set payment_received_at = now(), payment_received_by = v_actor where id = v_b.id;
    insert into public.booking_history (booking_id, actor_id, event) values (v_b.id, v_actor, 'payment_received');
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (v_b.id, v_actor, v_other, 'Payment marked received ✓');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received',
      format('%s marked payment received for "%s".', v_name, v_title),
      jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id, 'sender_id', v_actor));
  end if;
  perform set_config('app.booking_payment_received', '', true);
end;
$$;
revoke all on function public.mark_booking_payment_received(uuid, boolean) from public, anon;
grant execute on function public.mark_booking_payment_received(uuid, boolean) to authenticated;

-- Jobs: the same rule (body as 20261221090000, but the "who" check is the
-- shared function and the line + notice go to the other person).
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
  v_other uuid;
begin
  perform public.refuse_assistant_token();
  select job_id into v_job_id from public.bids where id = p_bid;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_job from public.jobs where id = v_job_id for share;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_bid from public.bids where id = p_bid and job_id = v_job_id for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_bid.status is distinct from 'accepted'
     or not public.can_mark_payment_received(v_actor, v_job.requester_id, v_bid.provider_id) then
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

  v_other := case when v_actor = v_job.requester_id then v_bid.provider_id else v_job.requester_id end;
  v_name := coalesce(public.profile_display_name(v_actor), case when v_actor = v_job.requester_id then 'The requester' else 'The provider' end);

  if p_undo then
    update public.bids set payment_sorted_at = null, payment_sorted_by = null where id = v_bid.id;
    delete from public.notifications
     where type = 'payment_received' and not read
       and metadata->>'bid_id' = v_bid.id::text;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received_undone');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_other, 'Payment received undone');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received_undone',
      format('%s undid "payment received" for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  else
    update public.bids set payment_sorted_at = now(), payment_sorted_by = v_actor where id = v_bid.id;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_other, 'Payment marked received ✓');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received',
      format('%s marked payment received for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  end if;
end;
$function$;

commit;
