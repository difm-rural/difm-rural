-- Disposable empty database only. Does not connect to difm.
-- 20261226090000_booking_agreed_price.sql: either person on a confirmed booking
-- sets / changes the agreed price; each change writes booking_history (old ->
-- new), a chat status line and a notice to the other person; nobody else, and
-- no direct column writes; the estimate is untouched.
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/booking-agreed-price.sql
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
create table public.bookings (id uuid primary key, service_id uuid, requester_id uuid, provider_id uuid, status text, total_amount numeric, created_at timestamptz default now());
create function public.booking_display_title(p_id uuid) returns text language sql stable as $$ select 'Fencing'::text $$;
create table public.service_booking_messages (id uuid primary key default gen_random_uuid(), booking_id uuid, sender_id uuid, receiver_id uuid, content text, created_at timestamptz default now());
-- Needed to compile 20261225090000's job RPC.
create table public.jobs (id uuid primary key, requester_id uuid, title text, status text);
create table public.bids (id uuid primary key, job_id uuid, provider_id uuid, status text, payment_sorted_at timestamptz, payment_sorted_by uuid);
create table public.notifications (id uuid primary key default gen_random_uuid(), user_id uuid, type text, body text, metadata jsonb, read boolean default false);
grant select, update, insert on public.bookings to authenticated;
grant select on public.service_booking_messages, public.notifications to authenticated;
alter table public.bookings enable row level security;
create policy participants on public.bookings using (auth.uid() in (requester_id, provider_id)) with check (true);
insert into public.profiles values ('00000000-0000-0000-0000-000000000001', 'Rita Requester'), ('00000000-0000-0000-0000-000000000002', 'Pat Provider');
insert into public.bookings values
  ('00000000-0000-0000-0000-0000000000b1', null, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'confirmed', 380),
  ('00000000-0000-0000-0000-0000000000b2', null, '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'pending', 380);
commit;

\ir ../supabase/migrations/20261225090000_booking_completion_payment.sql
\ir ../supabase/migrations/20261226090000_booking_agreed_price.sql

begin;
set local role authenticated;
do $$
declare n int; r record;
begin
  assert public.nz_money_text(450) = '$450' and public.nz_money_text(1450.5) = '$1,450.50', public.nz_money_text(1450.5);

  -- Outsider refused; pending booking refused; direct writes refused.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000009', true);
  begin perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b1', 450); raise exception 'outsider';
  exception when others then assert sqlerrm like 'Only the two people%', sqlerrm; end;
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  begin perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b2', 450); raise exception 'pending';
  exception when others then assert sqlerrm like 'The agreed price can be set once%', sqlerrm; end;
  begin perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b1', 0); raise exception 'zero';
  exception when others then assert sqlerrm like 'Enter the agreed price%', sqlerrm; end;
  begin update public.bookings set agreed_price = 1 where id = '00000000-0000-0000-0000-0000000000b1'; raise exception 'direct';
  exception when others then assert sqlerrm like 'Use "Agreed price"%', sqlerrm; end;

  -- Pat sets it: columns, history (old null), line + notice to Rita.
  perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b1', 450, '  Posts and wire, 2 days  ', true);
  select * into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b1';
  assert r.agreed_price = 450 and r.agreed_price_note = 'Posts and wire, 2 days' and r.agreed_price_materials_included
    and r.agreed_price_set_by = '00000000-0000-0000-0000-000000000002' and r.agreed_price_set_at is not null, 'saved';
  assert r.total_amount = 380, 'estimate untouched';
  select * into r from public.booking_history where event = 'agreed_price_set';
  assert r.actor_id = '00000000-0000-0000-0000-000000000002' and r.detail->'old' = 'null'::jsonb and (r.detail->'new'->>'amount')::numeric = 450, r.detail::text;
  select * into r from public.service_booking_messages;
  assert r.content = E'Agreed price set: $450 NZD (materials included).\nPosts and wire, 2 days' and r.receiver_id = '00000000-0000-0000-0000-000000000001', r.content;
  assert public.is_booking_payment_event(r.content), 'status line';
  select * into r from public.notifications where type = 'agreed_price_set';
  assert r.user_id = '00000000-0000-0000-0000-000000000001' and r.body = 'Pat Provider set the agreed price for "Fencing": $450 NZD (materials included).', r.body;

  -- Same values again: no-op.
  perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b1', 450, 'Posts and wire, 2 days', true);
  select count(*) into n from public.booking_history; assert n = 1, 'no-op';

  -- Rita changes it: old -> new, notice to Pat.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  perform public.set_booking_agreed_price('00000000-0000-0000-0000-0000000000b1', 420.5, null, false);
  select * into r from public.booking_history where actor_id = '00000000-0000-0000-0000-000000000001';
  assert (r.detail->'old'->>'amount')::numeric = 450 and (r.detail->'new'->>'amount')::numeric = 420.5 and r.detail->'new'->>'materials_included' = 'false', r.detail::text;
  select count(*) into n from public.service_booking_messages where content = 'Agreed price changed: $450 → $420.50 NZD (materials extra).' and receiver_id = '00000000-0000-0000-0000-000000000002';
  assert n = 1, 'change line';
  select count(*) into n from public.notifications where type = 'agreed_price_set' and user_id = '00000000-0000-0000-0000-000000000002'
    and body = 'Rita Requester changed the agreed price for "Fencing": $450 → $420.50 NZD (materials extra).';
  assert n = 1, 'change notice to Pat';
  select agreed_price_set_by into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b1';
  assert r.agreed_price_set_by = '00000000-0000-0000-0000-000000000001', 'set by Rita';

  -- A new booking can't arrive with an agreed price.
  insert into public.bookings (id, requester_id, provider_id, status, agreed_price, agreed_price_set_by)
  values ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'pending', 999, '00000000-0000-0000-0000-000000000001');
  select agreed_price, agreed_price_set_by into r from public.bookings where id = '00000000-0000-0000-0000-0000000000b3';
  assert r.agreed_price is null and r.agreed_price_set_by is null, 'cleared on insert';
end $$;
rollback;
\echo 'booking-agreed-price: all assertions passed'
