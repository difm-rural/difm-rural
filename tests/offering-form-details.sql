-- Disposable empty database only. Does not connect to difm.
-- 20261227090000_offering_form_details.sql: working hours + season end columns
-- (checked, shown in services_public), and best-effort map points for
-- free-text service areas from another offering with the same area name,
-- written through the private location so the public point stays rounded.
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/offering-form-details.sql
\set ON_ERROR_STOP on
begin;
create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function public.current_user_is_admin() returns boolean language sql stable as $$ select false $$;
create function public.locality_from_address(p text) returns text language sql immutable as $$ select p $$;
create table public.profiles (id uuid primary key);
create table public.bookings (id uuid primary key, service_id uuid, requester_id uuid, provider_id uuid, status text);
create table public.services (id uuid primary key, provider_id uuid, title text, location_name text, latitude numeric, longitude numeric,
  service_latitude numeric, service_longitude numeric, location_note text, is_active boolean default true, closed_at timestamptz,
  created_at timestamptz default now(),
  availability_enabled boolean default false, availability_status text, lead_time_type text, lead_time_min_days int, lead_time_max_days int,
  lead_time_date date, availability_message text, availability_updated_at timestamptz, website_url text, payment_methods text[] default '{}');
insert into public.services (id, title, location_name, latitude, longitude, created_at) values
  ('00000000-0000-0000-0000-0000000000a1', 'Has a pin', 'Cambridge', -37.884, 175.47, now() - interval '2 days'),
  ('00000000-0000-0000-0000-0000000000a2', 'Same town, no pin', ' cambridge ', null, null, now()),
  ('00000000-0000-0000-0000-0000000000a3', 'Unmatched', 'Out the back of Bulls', null, null, now());
commit;

-- The location privacy trigger these offerings already run under.
\ir ../supabase/migrations/20261124120000_listing_location_privacy.sql
drop view public.services_public;
\ir ../supabase/migrations/20261227090000_offering_form_details.sql

do $$
declare r record;
begin
  -- Matched by area name: private point set, public point rounded.
  select * into r from public.service_private_locations where service_id = '00000000-0000-0000-0000-0000000000a2';
  assert r.service_latitude = -37.9 and r.service_longitude = 175.5, r::text;
  select * into r from public.services where id = '00000000-0000-0000-0000-0000000000a2';
  assert r.service_latitude = -37.9 and r.service_longitude = 175.5 and r.latitude is null, r::text;
  -- Unmatched stays without a point (My offerings flags it).
  select * into r from public.services where id = '00000000-0000-0000-0000-0000000000a3';
  assert r.service_latitude is null, 'unmatched left alone';
  -- The pinned one is unchanged.
  select * into r from public.service_private_locations where service_id = '00000000-0000-0000-0000-0000000000a1';
  assert r.latitude = -37.884, r::text;

  -- New columns: checked, and public.
  update public.services set working_hours = 'Mon–Fri 7am–5pm', available_until = '2027-03-31' where id = '00000000-0000-0000-0000-0000000000a1';
  select working_hours, available_until, discovery_latitude into r from public.services_public where id = '00000000-0000-0000-0000-0000000000a1';
  assert r.working_hours = 'Mon–Fri 7am–5pm' and r.available_until = '2027-03-31' and r.discovery_latitude = -37.9, r::text;
  begin update public.services set working_hours = repeat('x', 81) where id = '00000000-0000-0000-0000-0000000000a1'; raise exception 'long';
  exception when check_violation then null; end;
  begin update public.services set working_hours = '<b>7am</b>' where id = '00000000-0000-0000-0000-0000000000a1'; raise exception 'markup';
  exception when check_violation then null; end;
end $$;
\echo 'offering-form-details: all assertions passed'
