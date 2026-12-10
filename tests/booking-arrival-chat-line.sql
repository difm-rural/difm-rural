-- Disposable empty database only. Does not connect to difm.
-- 20261224090000_booking_arrival_chat_line.sql: the provider setting, then
-- changing, a booking's arrival time posts a chat status line (no "New message"
-- notice) and the arrival_window_confirmed notice to the requester; only the
-- booking's provider can set it.
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/booking-arrival-chat-line.sql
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
create table public.services (id uuid primary key, title text);
create table public.bookings (id uuid primary key, service_id uuid, requester_id uuid, provider_id uuid, status text);
create function public.booking_display_title(p_id uuid) returns text language sql stable as $$
  select s.title from public.bookings b join public.services s on s.id = b.service_id where b.id = p_id $$;
create function public.arrival_expected_finish(p_start timestamptz, p_end timestamptz, p_expected timestamptz) returns timestamptz
  language sql immutable as $$ select coalesce(p_expected, p_end) $$;
create table public.work_schedules (id uuid primary key default gen_random_uuid(), job_id uuid, booking_id uuid, requester_id uuid, provider_id uuid,
  arrival_start_at timestamptz, arrival_end_at timestamptz, expected_complete_at timestamptz, set_by uuid, completion_prompted_at timestamptz, updated_at timestamptz default now());
create table public.service_booking_messages (id uuid primary key default gen_random_uuid(), booking_id uuid, sender_id uuid, receiver_id uuid, content text, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, type text, body text, metadata jsonb, read boolean default false);
insert into public.services values ('00000000-0000-0000-0000-0000000000c1', 'Hedge trimming');
-- Rita (…01) booked Pat (…02); …09 is an outsider.
insert into public.bookings values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1',
  '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed');
commit;

\ir ../supabase/migrations/20261224090000_booking_arrival_chat_line.sql

begin;
do $$
declare n int; r record; v_start timestamptz := date_trunc('day', now()) + interval '2 days 20 hours';
begin
  -- The requester cannot set it.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  begin
    perform public.set_work_arrival_window(null, '00000000-0000-0000-0000-0000000000b1', v_start, v_start + interval '30 minutes');
    raise exception 'requester should be refused';
  exception when others then
    assert sqlerrm like 'Only the confirmed provider%', sqlerrm;
  end;

  -- Provider sets it: schedule, "set" chat line from Pat to Rita, notice to Rita.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  perform public.set_work_arrival_window(null, '00000000-0000-0000-0000-0000000000b1', v_start, v_start + interval '30 minutes');
  select count(*) into n from public.work_schedules where booking_id = '00000000-0000-0000-0000-0000000000b1' and arrival_start_at = v_start;
  assert n = 1, 'schedule saved';
  select * into r from public.service_booking_messages;
  assert r.sender_id = '00000000-0000-0000-0000-000000000002' and r.receiver_id = '00000000-0000-0000-0000-000000000001', 'line from provider to requester';
  assert r.content = 'Arrival time set: around ' || to_char(v_start at time zone 'Pacific/Auckland', 'Dy FMDD Mon YYYY, FMHH12:MI am') || '.', r.content;
  assert public.is_booking_payment_event(r.content), 'status line, no New message';
  select count(*) into n from public.notifications where type = 'arrival_window_confirmed' and user_id = '00000000-0000-0000-0000-000000000001';
  assert n = 1, 'requester notified';

  -- Provider changes it: "changed" line, second notice, still one schedule row.
  perform public.set_work_arrival_window(null, '00000000-0000-0000-0000-0000000000b1', v_start + interval '1 day', v_start + interval '1 day 30 minutes');
  select count(*) into n from public.work_schedules; assert n = 1, 'one schedule row';
  select count(*) into n from public.service_booking_messages where content like 'Arrival time changed: around %';
  assert n = 1, 'changed line';
  assert public.is_booking_payment_event((select content from public.service_booking_messages where content like 'Arrival time changed%')), 'changed is a status line';
  select count(*) into n from public.notifications where type = 'arrival_window_confirmed';
  assert n = 2, 'notified on change';

  -- A typed message is still an ordinary message.
  assert not public.is_booking_payment_event('Arrival time set? see you then'), 'typed text';
  -- Existing booking events still recognised.
  assert public.is_booking_payment_event('Booking marked complete ✓') and public.is_booking_payment_event('Declined this booking request.'), 'existing lines';

  -- A past time is refused.
  begin
    perform public.set_work_arrival_window(null, '00000000-0000-0000-0000-0000000000b1', now() - interval '1 hour', now() - interval '30 minutes');
    raise exception 'past should be refused';
  exception when others then
    assert sqlerrm like 'Choose an arrival time in the future%', sqlerrm;
  end;
end $$;
rollback;
\echo 'booking-arrival-chat-line: all assertions passed'
