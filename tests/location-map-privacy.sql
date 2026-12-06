-- Disposable empty database only. Does not connect to difm.
-- Checks what the detail-screen location maps can receive per viewer:
--   jobs_public (20261121093421; the location columns are unchanged in
--   20261205090000) and services_public / service_private_locations
--   (20261124120000). Run: psql -X -v ON_ERROR_STOP=1 -f tests/location-map-privacy.sql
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
create function public.current_user_is_admin() returns boolean language sql stable as $$ select false $$;
create function public.locality_from_address(addr text) returns text language sql immutable as $$
  select nullif(btrim(regexp_replace((regexp_split_to_array(regexp_replace(addr, ',\s*New Zealand$', ''), ','))[array_upper(regexp_split_to_array(regexp_replace(addr, ',\s*New Zealand$', ''), ','), 1)], '\d+', '', 'g')), '')
$$;

-- Jobs fixture (columns the view reads).
create table public.jobs (
  id uuid primary key, requester_id uuid, title text, description text, category text, price_type text, price numeric,
  status text, visibility text, hide_exact_location boolean not null default false, location_area text,
  schedule_type text, scheduled_date date, date_from date, date_to date, materials_type text, access_conditions text[],
  photos text[], area_hectares numeric, cancellation_reason text, cancellation_note text, created_at timestamptz default now(),
  location_name text, latitude double precision, longitude double precision, location_note text, area_polygon jsonb
);
create table public.bids (id uuid primary key, job_id uuid, provider_id uuid, status text);
create function public.can_view_job(p_job uuid) returns boolean language sql stable as $$
  select exists(select 1 from public.jobs j where j.id = p_job and (j.visibility = 'public' or j.requester_id = auth.uid()))
$$;
create function public.job_awarded_to(p_job uuid, p_user uuid) returns boolean language sql stable as $$
  select exists(select 1 from public.bids b where b.job_id = p_job and b.provider_id = p_user and b.status = 'accepted')
$$;
\ir ../supabase/migrations/20261121093421_job_location_locality_only.sql

-- Owner 1, accepted provider 2, other member 3.
insert into public.jobs (id, requester_id, title, status, visibility, hide_exact_location, location_area, location_name, latitude, longitude, location_note, area_polygon) values
 ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000001', 'Fence', 'accepted', 'public', false, 'Gordonton',
  '12 Gordonton Road, Gordonton, New Zealand', -37.787654, 175.279876, 'Gate code 1234', '[{"latitude":-37.78,"longitude":175.27},{"latitude":-37.79,"longitude":175.28},{"latitude":-37.78,"longitude":175.29}]'),
 ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000001', 'House sit', 'open', 'public', true, 'Cambridge',
  '5 Hidden Lane, Cambridge, New Zealand', -37.891234, 175.471234, null, null),
 ('00000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000000001', 'No location', 'open', 'public', false, null,
  null, null, null, null, null);
insert into public.bids values ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000002', 'accepted');

create function pg_temp.job_as(p_uid text, p_job text) returns public.jobs_public language plpgsql as $$
declare r public.jobs_public;
begin
  perform set_config('test.uid', p_uid, true);
  select * into r from public.jobs_public where id = p_job::uuid;
  return r;
end $$;

do $$
declare r public.jobs_public;
begin
  -- Owner: exact.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000a');
  assert r.location_exact and r.latitude = -37.787654 and r.location_name like '12 Gordonton Road%' and r.area_polygon is not null, 'owner sees exact';
  -- Accepted provider: exact.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a');
  assert r.location_exact and r.longitude = 175.279876 and r.location_note is not null, 'accepted provider sees exact';
  -- Another member: area name, ~1 km point, no address/note/polygon.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a');
  assert not r.location_exact, 'other: not exact';
  assert r.location_name = 'Gordonton', 'other: area name only';
  assert r.latitude = -37.79 and r.longitude = 175.28, format('other: rounded point, got %s,%s', r.latitude, r.longitude);
  assert r.location_note is null and r.area_polygon is null, 'other: no note or polygon';
  -- Guest (no uid): same as another member.
  r := pg_temp.job_as('', '00000000-0000-0000-0000-00000000000a');
  assert not r.location_exact and r.latitude = -37.79 and r.location_note is null, 'guest: coarse only';
  -- Hidden-location job, another member: no coordinates and no address at all.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b');
  assert r.latitude is null and r.longitude is null and r.location_name is null and r.location_area = 'Cambridge', 'hidden: suburb only';
  -- Hidden-location job, owner: exact.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000000b');
  assert r.location_exact and r.latitude = -37.891234, 'hidden: owner exact';
  -- No location: nothing to map, no error.
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000c');
  assert r.latitude is null and r.location_name is null and r.location_area is null, 'no location: nulls';
end $$;

-- Listings fixture (columns the listing migration reads).
create table public.services (
  id uuid primary key, provider_id uuid, title text, is_active boolean default true, closed_at timestamptz,
  location_name text, latitude numeric, longitude numeric, service_latitude numeric, service_longitude numeric, location_note text
);
alter table public.services enable row level security;
create policy "public read" on public.services for select to anon, authenticated using (true);
grant select on public.services to anon, authenticated;
create table public.bookings (id uuid primary key, service_id uuid, requester_id uuid, provider_id uuid, status text);
grant select on public.bookings to authenticated;
-- Listing provider 1; requester 2 has a confirmed booking; 3 only a pending one; 4 none.
insert into public.services (id, provider_id, title, location_name, latitude, longitude, service_latitude, service_longitude, location_note) values
 ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000001', 'Grazing', '40 Ngaroto Road, Te Awamutu, New Zealand', -38.012345, 175.332123, -38.012345, 175.332123, 'Back paddock');
insert into public.bookings values
 ('00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001', 'confirmed'),
 ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001', 'pending');
commit;

\ir ../supabase/migrations/20261124120000_listing_location_privacy.sql

begin;
set local role authenticated;
do $$
declare s record; p record; n int;
begin
  -- Base table and public view never carry the exact point any more.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000004', true);
  select * into s from public.services where id = '00000000-0000-0000-0000-0000000000a1';
  assert s.latitude is null and s.location_note is null and s.location_name = 'Te Awamutu', 'services: scrubbed';
  assert s.service_latitude = -38.0 and s.service_longitude = 175.3, format('services: ~11 km point, got %s,%s', s.service_latitude, s.service_longitude);
  select * into s from public.services_public where id = '00000000-0000-0000-0000-0000000000a1';
  assert s.latitude is null and s.discovery_latitude = -38.0, 'services_public: coarse only';
  -- Other member and pending requester: no private row.
  select count(*) into n from public.service_private_locations;
  assert n = 0, 'stranger: no private location';
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000003', true);
  select count(*) into n from public.service_private_locations;
  assert n = 0, 'pending requester: no private location';
  -- Owner and confirmed requester: exact.
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000001', true);
  select * into p from public.service_private_locations;
  assert p.latitude = -38.012345 and p.location_name like '40 Ngaroto Road%', 'owner: exact';
  perform set_config('test.uid', '00000000-0000-0000-0000-000000000002', true);
  select * into p from public.service_private_locations;
  assert p.longitude = 175.332123, 'booked requester: exact';
end $$;
rollback;
\echo 'location-map-privacy: ok'
