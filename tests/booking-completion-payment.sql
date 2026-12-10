-- Disposable empty database only. Does not connect to difm.
-- 20261225090000_booking_completion_payment.sql: the provider completes a
-- booking with a work date (today when none is sent); nobody else can set it;
-- "payment received" (provider only, once complete) writes booking_history,
-- a chat status line and a notice to the requester, and undo does the same;
-- booking_history is readable by the two people only.
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/booking-completion-payment.sql
\set ON_ERROR_STOP on
begin;
create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema public, auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function public.refuse_assistant_token() returns void language sql as $$ select $$;
create table public.profiles (id uuid primary key, full_name text);
create function public.profile_display_name(p_id uuid) returns text language sql stable as $$ select full_name from public.profiles where id = p_id $$;
create table public.bookings (id uuid primary key, service_id uuid, requester_id uuid, provider_id uuid, status text, created_at timestamptz default now());
create function public.booking_display_title(p_id uuid) returns text language sql stable as $$ select 'Hedge trimming'::text $$;
create table public.service_booking_messages (id uuid primary key default gen_random_uuid(), booking_id uuid, sender_id uuid, receiver_id uuid, content text, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, type text, body text, metadata jsonb, read boolean default false);
grant select, update on public.bookings to authenticated;
grant select on public.service_booking_messages, public.notifications to authenticated;
alter table public.bookings enable row level security;
create policy participants on public.bookings using (auth.uid() in (requester_id, provider_id));

insert into public.profiles values ('00000000-0000-0000-0000-000000000001', 'Rita Requester'), ('00000000-0000-0000-0000-000000000002', 'Pat Provider');
insert into public.bookings values
  ('00000000-0000-0000-0000-0000000000b1', null, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed', now() - interval '3 days'),
  ('00000000-0000-0000-0000-0000000000b2', null, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed', now() - interval '3 days'),
  ('00000000-0000-0000-0000-0000000000b3', null, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed', now() - interval '3 days');
commit;

\ir ../supabase/migrations/20261225090000_booking_completion_payment.sql

begin;
set local role authenticated;
do $$
declare n int; r record; v_today date := (now() at time zone 'Pacific/Auckland')::date;
begin
  -- Requester can't set the work date.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  begin
    update public.bookings set work_done_on = v_today where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'requester should be refused';
  exception when others then assert sqlerrm like 'The work date is set by the provider%', sqlerrm; end;

  -- Provider can't set it outside completion.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  begin
    update public.bookings set work_done_on = v_today where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'set outside completion should be refused';
  exception when others then assert sqlerrm like 'The work date is set by the provider%', sqlerrm; end;

  -- Provider completes with a date; a silly date is refused.
  begin
    update public.bookings set status = 'completed', work_done_on = v_today - 400 where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'old date should be refused';
  exception when others then assert sqlerrm like 'Choose the day the work was done%', sqlerrm; end;
  update public.bookings set status = 'completed', work_done_on = v_today - 1 where id = '00000000-0000-0000-0000-0000000000b1';
  select * into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b1';
  assert r.work_done_on = v_today - 1, 'work date saved';
  -- No date sent (older app): today.
  update public.bookings set status = 'completed' where id = '00000000-0000-0000-0000-0000000000b2';
  select work_done_on into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b2';
  assert r.work_done_on = v_today, 'defaults to today';

  -- Nobody writes payment columns directly.
  begin
    update public.bookings set payment_received_at = now() where id = '00000000-0000-0000-0000-0000000000b1';
    raise exception 'direct payment write should be refused';
  exception when others then assert sqlerrm like 'Use "Payment received"%', sqlerrm; end;

  -- Requester can't mark payment received.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  begin
    perform public.mark_booking_payment_received('00000000-0000-0000-0000-0000000000b1');
    raise exception 'requester should be refused';
  exception when others then assert sqlerrm like 'Only the provider%', sqlerrm; end;

  -- Provider marks: column, history, chat line, notice.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  perform public.mark_booking_payment_received('00000000-0000-0000-0000-0000000000b1');
  select * into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b1';
  assert r.payment_received_at is not null and r.payment_received_by = '00000000-0000-0000-0000-000000000002', 'marked';
  select count(*) into n from public.booking_history where event = 'payment_received'; assert n = 1, 'history';
  select count(*) into n from public.service_booking_messages where content = 'Payment marked received ✓'
    and sender_id = '00000000-0000-0000-0000-000000000002' and receiver_id = '00000000-0000-0000-0000-000000000001';
  assert n = 1, 'chat line';
  assert public.is_booking_payment_event('Payment marked received ✓') and public.is_booking_payment_event('Payment received undone'), 'status lines';
  assert public.is_booking_payment_event('Arrival time set: around Sat 12 Dec 2026, 9:00 am.'), 'arrival lines kept';
  select * into r from public.notifications where type = 'payment_received';
  assert r.user_id = '00000000-0000-0000-0000-000000000001' and r.body = 'Pat Provider marked payment received for "Hedge trimming".', coalesce(r.body, 'none');
  perform public.mark_booking_payment_received('00000000-0000-0000-0000-0000000000b1');
  select count(*) into n from public.booking_history; assert n = 1, 'repeat is a no-op';

  -- Undo while unread: notice withdrawn, undo history + line + notice.
  perform public.mark_booking_payment_received('00000000-0000-0000-0000-0000000000b1', true);
  select payment_received_at into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b1';
  assert r.payment_received_at is null, 'undone';
  select count(*) into n from public.notifications where type = 'payment_received'; assert n = 0, 'unread notice withdrawn';
  select count(*) into n from public.notifications where type = 'payment_received_undone'; assert n = 1, 'undo notice';
  select count(*) into n from public.service_booking_messages where content = 'Payment received undone'; assert n = 1, 'undo line';

  -- Not complete yet: refused.
  begin
    perform public.mark_booking_payment_received('00000000-0000-0000-0000-0000000000b3');
    raise exception 'incomplete booking should be refused';
  exception when others then assert sqlerrm like 'Payment can be recorded once%', sqlerrm; end;
end $$;

-- History: the two people read it, others don't.
do $$
declare n int;
begin
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  select count(*) into n from public.booking_history; assert n = 2, format('requester reads (%s)', n);
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000009', true);
  select count(*) into n from public.booking_history; assert n = 0, 'outsider reads nothing';
  begin
    insert into public.booking_history (booking_id, event) values ('00000000-0000-0000-0000-0000000000b1', 'payment_received');
    raise exception 'insert should be refused';
  exception when insufficient_privilege then null; end;
end $$;
rollback;

\echo 'booking-completion-payment: all assertions passed'
