-- Disposable empty database only. Does not connect to difm.
-- Exact location (address, GPS, note) for bookings AND jobs is returned only to
-- the requester and the accepted/confirmed provider. Pending provider, other
-- provider, anon and an OAuth assistant token get the approximate area only,
-- through every path a client has: the base table, the public view, the
-- private table, and PostgREST-style embeds (plain joins under RLS).
--   bookings: 20261228090000_booking_location_privacy.sql
--   jobs:     20261121093421_job_location_locality_only.sql + assistant tokens
--             20261229090000_assistant_job_location_guard.sql. The latest
--             jobs_public keeps the same masking (tests/location-privacy.test.mjs).
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/location-privacy.sql
\set ON_ERROR_STOP on
begin;
create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
grant usage on schema public, auth to anon, authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('test.role', true), ''), 'authenticated') $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
create function public.current_user_is_admin() returns boolean language sql stable as $$ select coalesce(current_setting('test.admin', true), '') = '1' $$;
create function public.is_assistant_token() returns boolean language sql stable set search_path = '' as $$ select (auth.jwt() ->> 'client_id') is not null $$;
grant execute on all functions in schema auth to anon, authenticated;

-- Copied verbatim from 20261108204831_recently_filled_locality.sql.
create or replace function public.locality_from_address(addr text) returns text
language plpgsql immutable set search_path = public as $$
declare parts text[]; n int; town text;
begin
  if addr is null or btrim(addr) = '' then return null; end if;
  select array_agg(btrim(p)) into parts from regexp_split_to_table(addr, ',') as p where btrim(p) <> '';
  if parts is null then return null; end if;
  n := array_length(parts, 1);
  if n >= 1 and parts[n] ~* '^(new zealand|aotearoa|nz)$' then n := n - 1; end if;
  if n < 1 then return null; end if;
  town := btrim(regexp_replace(regexp_replace(parts[n], '\d+', ' ', 'g'), '\s+', ' ', 'g'));
  if town = '' or town !~ '[[:alpha:]]' then return null; end if;
  if town ~* '\y(road|rd|street|st|avenue|ave|lane|ln|drive|dr|highway|hwy|place|pl|crescent|cres|terrace|tce|close|court|ct|parade|grove|boulevard|blvd|quay|esplanade|motorway|way|row|mews)\y\s*$' then
    return null;
  end if;
  return town;
end $$;

-- Jobs: tables + the audience helpers and raw-row policy from
-- 20261118140000_job_invitation_security.sql (verbatim where it matters).
create table public.jobs (id uuid primary key, requester_id uuid, title text, description text, category text,
  price_type text, price numeric, status text, visibility text default 'public', hide_exact_location boolean default false,
  location_area text, schedule_type text, scheduled_date date, date_from date, date_to date, materials_type text,
  access_conditions text, photos text[], area_hectares numeric, cancellation_reason text, cancellation_note text,
  created_at timestamptz default now(), location_name text, latitude double precision, longitude double precision,
  location_note text, area_polygon jsonb, accepted_at timestamptz);
create table public.bids (id uuid primary key, job_id uuid references public.jobs(id), provider_id uuid, status text);
create function public.job_invitation_active(p_job uuid, p_provider uuid) returns boolean language sql stable as $$ select false $$;
create function public.job_awarded_to(p_job uuid,p_provider uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.jobs j join public.bids b on b.job_id=j.id
  where j.id=p_job and b.provider_id=p_provider and b.status='accepted'
    and b.provider_id<>j.requester_id
    and (j.status in ('accepted','in_progress','awaiting_completion','cancellation_requested','completed')
      or (j.status='cancelled' and j.accepted_at is not null))
    and not exists(select 1 from public.bids other where other.job_id=j.id
                   and other.id<>b.id and other.status='accepted'));
$$;
create function public.is_accepted_provider(p_job_id uuid)
returns boolean language sql stable security definer set search_path='' as $$ select public.job_awarded_to(p_job_id,auth.uid()); $$;
create function public.can_view_job(p_job uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.jobs j where j.id=p_job and (
  j.visibility='public' or j.requester_id=auth.uid()
  or public.job_invitation_active(j.id,auth.uid()) or public.job_awarded_to(j.id,auth.uid())
  or public.current_user_is_admin() or auth.role()='service_role'));
$$;
grant select on public.jobs, public.bids to anon, authenticated;
alter table public.jobs enable row level security;
alter table public.bids enable row level security;
create policy "Participants read raw jobs" on public.jobs for select to authenticated
 using(requester_id=auth.uid() or public.is_accepted_provider(id));
create policy bids_read on public.bids for select using (true);

-- Bookings: the columns and policies from the baseline / 20260629120000.
create table public.bookings (id uuid primary key default gen_random_uuid(), service_id uuid, requester_id uuid,
  provider_id uuid, status text default 'pending', total_amount numeric default 0, location_name text,
  latitude numeric, longitude numeric, location_note text, created_at timestamptz default now());
grant select, insert, update on public.bookings to anon, authenticated;
alter table public.bookings enable row level security;
create policy "Users can view their bookings" on public.bookings for select using (auth.uid() = requester_id or auth.uid() = provider_id);
create policy "Admins can view all bookings" on public.bookings for select to authenticated using (public.current_user_is_admin());
create policy "Requesters can insert bookings" on public.bookings for insert with check (auth.uid() = requester_id);
create policy "Users can update their bookings" on public.bookings for update using (auth.uid() = requester_id or auth.uid() = provider_id);

-- Rita requests; Pat (pending), Cara (confirmed), Otto (other provider).
insert into public.jobs (id, requester_id, title, status, location_area, location_name, latitude, longitude, location_note, hide_exact_location, accepted_at) values
  ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Open fence job', 'open', null, '12 Kahikatea Road, Waitoki 0871', -36.61234, 174.51234, 'Gate code 1234', false, null),
  ('00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000001', 'Accepted fence job', 'accepted', null, '12 Kahikatea Road, Waitoki 0871', -36.61234, 174.51234, 'Gate code 1234', false, now()),
  ('00000000-0000-0000-0000-0000000000a3', '00000000-0000-0000-0000-000000000001', 'Hidden job', 'open', 'Kaukapakapa', '9 Hidden Lane, Kaukapakapa', -36.6, 174.5, 'Dogs', true, null);
insert into public.bids values
  ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', 'pending'),
  ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000003', 'accepted'),
  ('00000000-0000-0000-0000-0000000000c3', '00000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-000000000002', 'rejected');
-- An existing booking from before the migration (backfill path).
insert into public.bookings (id, requester_id, provider_id, status, location_name, latitude, longitude, location_note) values
  ('00000000-0000-0000-0000-0000000000b0', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'confirmed', '12 Kahikatea Road, Waitoki 0871', -36.61234, 174.51234, 'Gate code 1234');
commit;

\ir ../supabase/migrations/20261121093421_job_location_locality_only.sql
\ir ../supabase/migrations/20261228090000_booking_location_privacy.sql
\ir ../supabase/migrations/20261229090000_assistant_job_location_guard.sql

-- New bookings go through the trigger, as Rita (the app inserts as the requester).
begin;
set local role authenticated;
select set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
insert into public.bookings (id, requester_id, provider_id, status, location_name, latitude, longitude, location_note) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', 'pending', '12 Kahikatea Road, Waitoki 0871', -36.61234, 174.51234, 'Gate code 1234'),
  ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000003', 'pending', '12 Kahikatea Road, Waitoki 0871', -36.61234, 174.51234, 'Gate code 1234');
commit;
-- b2 is confirmed afterwards (status change only; location untouched).
update public.bookings set status = 'confirmed' where id = '00000000-0000-0000-0000-0000000000b2';

do $$ declare r record; begin
  for r in select * from public.bookings loop
    assert r.location_name = 'Waitoki' and r.latitude = -36.61 and r.longitude = 174.51 and r.location_note is null,
      'base booking row must hold the area only: ' || row_to_json(r)::text;
  end loop;
  assert (select count(*) from public.booking_private_locations where location_name = '12 Kahikatea Road, Waitoki 0871'
    and latitude = -36.61234 and location_note = 'Gate code 1234') = 3, 'exact copies kept privately (backfill + 2 inserts)';
end $$;

-- Each role, each path. exact_* count rows where the exact value is visible.
create function pg_temp.check_role(p_label text, p_role text, p_uid text, p_jwt text,
  p_booking_rows int, p_exact_bookings int, p_raw_jobs int, p_exact_view_jobs int) returns void language plpgsql as $$
declare n int;
begin
  perform set_config('test.uid', coalesce(p_uid, ''), true);
  perform set_config('test.jwt', coalesce(p_jwt, ''), true);
  execute 'set local role ' || p_role;

  -- 1. Direct bookings select: never exact, for anyone.
  select count(*) into n from public.bookings where location_name like '%Kahikatea%' or location_note is not null or latitude = -36.61234;
  assert n = 0, p_label || ': exact location readable from bookings';
  select count(*) into n from public.bookings;
  assert n = p_booking_rows, p_label || ': bookings rows ' || n;

  -- 2. Private table (and the embed bookings -> booking_private_locations).
  if p_role = 'anon' then
    begin
      perform 1 from public.booking_private_locations;
      assert false, p_label || ': anon must not select booking_private_locations';
    exception when insufficient_privilege then null;
    end;
  else
    select count(*) into n from public.bookings b join public.booking_private_locations p on p.booking_id = b.id
      where p.location_name like '%Kahikatea%' and p.location_note = 'Gate code 1234';
    assert n = p_exact_bookings, p_label || ': exact bookings ' || n || ' expected ' || p_exact_bookings;
  end if;

  -- 3. Raw jobs table: only participants' rows exist at all.
  select count(*) into n from public.jobs;
  assert n = p_raw_jobs, p_label || ': raw jobs ' || n || ' expected ' || p_raw_jobs;

  -- 4. jobs_public: exact for participants only; everyone else the area.
  select count(*) into n from public.jobs_public where location_name like '%Road%' or location_name like '%Lane%'
    or location_note is not null or area_polygon is not null or latitude in (-36.61234, -36.6) and location_exact;
  assert n = p_exact_view_jobs, p_label || ': exact jobs_public rows ' || n || ' expected ' || p_exact_view_jobs;
  select count(*) into n from public.jobs_public where not location_exact and location_name is not null
    and location_name not in ('Waitoki', 'Kaukapakapa');
  assert n = 0, p_label || ': approximate job location must be the area';
  select count(*) into n from public.jobs_public where not location_exact and latitude is not null and latitude <> round(latitude::numeric, 2);
  assert n = 0, p_label || ': approximate job point must be rounded';

  reset role;
end $$;

begin;
-- label, role, uid, jwt, booking rows, exact bookings, raw jobs, exact jobs_public rows
select pg_temp.check_role('requester Rita', 'authenticated', '00000000-0000-0000-0000-000000000001', null, 3, 3, 3, 3);
select pg_temp.check_role('pending provider Pat', 'authenticated', '00000000-0000-0000-0000-000000000002', null, 1, 0, 0, 0);
select pg_temp.check_role('confirmed provider Cara', 'authenticated', '00000000-0000-0000-0000-000000000003', null, 2, 2, 1, 1);
select pg_temp.check_role('other provider Otto', 'authenticated', '00000000-0000-0000-0000-000000000004', null, 0, 0, 0, 0);
select pg_temp.check_role('anon', 'anon', null, null, 0, 0, 0, 0);
-- Rita's own AI connector (OAuth assistant token): area only, bookings and
-- her own jobs (20261229090000): no raw jobs rows, nothing exact in jobs_public.
select pg_temp.check_role('Rita via assistant token', 'authenticated', '00000000-0000-0000-0000-000000000001', '{"client_id":"claude"}', 3, 0, 0, 0);
-- Cara's assistant: not even the job she was awarded.
select pg_temp.check_role('Cara via assistant token', 'authenticated', '00000000-0000-0000-0000-000000000003', '{"client_id":"claude"}', 2, 0, 0, 0);
commit;

-- Pat's pending request becomes visible once confirmed; a decline never does.
begin;
update public.bookings set status = 'confirmed' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check_role('Pat after confirming', 'authenticated', '00000000-0000-0000-0000-000000000002', null, 1, 1, 0, 0);
update public.bookings set status = 'declined' where id = '00000000-0000-0000-0000-0000000000b1';
select pg_temp.check_role('Pat after declining', 'authenticated', '00000000-0000-0000-0000-000000000002', null, 1, 0, 0, 0);
rollback;

-- Writes: nobody writes the private table directly; a retried insert with the
-- same id cannot replace the private address; admins can read it.
begin;
set local role authenticated;
select set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin
    insert into public.booking_private_locations values ('00000000-0000-0000-0000-0000000000b1', 'x', 0, 0, null);
    assert false, 'direct insert into booking_private_locations must fail';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.booking_private_locations set location_name = 'x';
    assert false, 'direct update of booking_private_locations must fail';
  exception when insufficient_privilege then null;
  end;
end $$;
select set_config('test.uid', '00000000-0000-0000-0000-000000000009', true);
select set_config('test.admin', '1', true);
do $$ begin
  assert (select count(*) from public.booking_private_locations) = 3, 'admin reads booking locations';
end $$;
rollback;

begin;
insert into public.bookings (id, requester_id, provider_id, location_name) values
  ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002', '1 Other St, Elsewhere')
  on conflict (id) do nothing;
do $$ begin
  assert (select location_name from public.booking_private_locations where booking_id = '00000000-0000-0000-0000-0000000000b1') = '12 Kahikatea Road, Waitoki 0871',
    'a retried insert must not overwrite the private address';
end $$;
-- Deleting a booking removes its private location.
delete from public.bookings where id = '00000000-0000-0000-0000-0000000000b2';
do $$ begin
  assert not exists (select 1 from public.booking_private_locations where booking_id = '00000000-0000-0000-0000-0000000000b2'), 'cascade delete';
end $$;
rollback;

\echo location-privacy: all assertions passed
