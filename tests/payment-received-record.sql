-- Disposable empty database only. Does not connect to difm.
-- 20261221090000_payment_received_record.sql: marking / undoing "payment
-- received" writes job_history, a chat status line and a notice to the
-- requester; job_history is readable by the two participants only.
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/payment-received-record.sql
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
create table public.profiles (id uuid primary key, full_name text, display_name text);
create function public.profile_display_name(p_id uuid) returns text language sql stable as $$
  select coalesce(nullif(btrim(full_name), ''), nullif(btrim(display_name), '')) from public.profiles where id = p_id $$;
create table public.jobs (id uuid primary key, requester_id uuid, title text, status text);
create table public.bids (id uuid primary key, job_id uuid, provider_id uuid, status text, payment_sorted_at timestamptz, payment_sorted_by uuid);
create table public.messages (id uuid primary key default gen_random_uuid(), job_id uuid, sender_id uuid, receiver_id uuid, content text, created_at timestamptz default now());
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, type text, body text, metadata jsonb, read boolean default false);
create function public.job_owner_id(p_job_id uuid) returns uuid language sql stable security definer as $$
  select j.requester_id from public.jobs j where j.id = p_job_id and j.requester_id = auth.uid() $$;
create function public.is_accepted_provider(p_job_id uuid) returns boolean language sql stable security definer as $$
  select exists(select 1 from public.bids b where b.job_id = p_job_id and b.provider_id = auth.uid() and b.status = 'accepted') $$;
grant execute on all functions in schema public to authenticated;

insert into public.profiles values ('00000000-0000-0000-0000-000000000001', 'Rita Requester', null), ('00000000-0000-0000-0000-000000000002', 'Paul Croft', null);
insert into public.jobs values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000001', 'Fence', 'completed');
insert into public.bids values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000002', 'accepted', null, null);
commit;

\ir ../supabase/migrations/20261221090000_payment_received_record.sql

begin;
do $$
declare n int; r record;
begin
  -- The requester cannot mark it (unchanged rule).
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  begin
    perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1');
    raise exception 'requester should be refused';
  exception when others then
    assert sqlerrm like 'Only the provider%', sqlerrm;
  end;

  -- Provider marks: history, chat line, notice.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1');
  select * into r from public.bids;
  assert r.payment_sorted_at is not null and r.payment_sorted_by = '00000000-0000-0000-0000-000000000002', 'bid marked';
  select count(*) into n from public.job_history where event = 'payment_received' and actor_id = '00000000-0000-0000-0000-000000000002';
  assert n = 1, 'history on mark';
  select count(*) into n from public.messages where content = 'Payment marked received ✓' and sender_id = '00000000-0000-0000-0000-000000000002' and receiver_id = '00000000-0000-0000-0000-000000000001';
  assert n = 1, 'chat line on mark';
  assert public.is_job_event_line('Payment marked received ✓') and public.is_job_event_line('Payment received undone'), 'status lines, no New message';
  select * into r from public.notifications where type = 'payment_received';
  assert r.user_id = '00000000-0000-0000-0000-000000000001' and r.body = 'Paul Croft marked payment received for "Fence".', coalesce(r.body, 'no notice');

  -- Marking again is a no-op.
  perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1');
  select count(*) into n from public.job_history;
  assert n = 1, 'repeat mark is a no-op';

  -- Rita reads the notice; then Paul undoes: the read notice stays, plus an undo notice.
  update public.notifications set read = true where type = 'payment_received';
  perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1', true);
  select count(*) into n from public.job_history where event = 'payment_received_undone';
  assert n = 1, 'history on undo';
  select count(*) into n from public.messages where content = 'Payment received undone';
  assert n = 1, 'chat line on undo';
  select count(*) into n from public.notifications where type = 'payment_received_undone' and user_id = '00000000-0000-0000-0000-000000000001';
  assert n = 1, 'undo notice';
  select count(*) into n from public.notifications where type = 'payment_received';
  assert n = 1, 'read mark notice kept';

  -- Mark + undo while unread: the unread mark notice is withdrawn.
  perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1');
  perform public.mark_job_payment_sorted('00000000-0000-0000-0000-0000000000b1', true);
  select count(*) into n from public.notifications where type = 'payment_received' and not read;
  assert n = 0, 'unread mark notice withdrawn on undo';
end $$;

-- job_history RLS: the two participants read it; anyone else sees nothing.
set local role authenticated;
do $$
declare n int;
begin
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  select count(*) into n from public.job_history; assert n = 4, format('requester reads history (%s)', n);
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  select count(*) into n from public.job_history; assert n = 4, 'provider reads history';
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000009', true);
  select count(*) into n from public.job_history; assert n = 0, 'outsider reads nothing';
  begin
    insert into public.job_history (job_id, actor_id, event) values ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000009', 'payment_received');
    raise exception 'insert should be refused';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
\echo 'payment-received-record: all assertions passed'
