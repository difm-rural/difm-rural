-- Disposable empty database only. Does not connect to difm.
-- Who gets the exact job location from jobs_public, using the REAL award and
-- audience rules (job_awarded_to / can_view_job as defined in
-- 20261118140000_job_invitation_security.sql, copied below with the invitation
-- check stubbed) and the view from 20261121093421_job_location_locality_only.sql.
--   accepted provider (accepted / in_progress / completed job) -> exact
--   pending or declined bidder, other member, guest           -> approximate only
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/accepted-provider-location.sql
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
create function public.job_invitation_active(p_job uuid, p_user uuid) returns boolean language sql stable as $$ select false $$;
create function public.locality_from_address(addr text) returns text language sql immutable as $$
  select nullif(btrim(regexp_replace((regexp_split_to_array(regexp_replace(addr, ',\s*New Zealand$', ''), ','))[array_upper(regexp_split_to_array(regexp_replace(addr, ',\s*New Zealand$', ''), ','), 1)], '\d+', '', 'g')), '')
$$;

create table public.jobs (
  id uuid primary key, requester_id uuid, title text, description text, category text, price_type text, price numeric,
  status text, visibility text, hide_exact_location boolean not null default false, location_area text,
  schedule_type text, scheduled_date date, date_from date, date_to date, materials_type text, access_conditions text[],
  photos text[], area_hectares numeric, cancellation_reason text, cancellation_note text, created_at timestamptz default now(),
  location_name text, latitude double precision, longitude double precision, location_note text, area_polygon jsonb,
  accepted_at timestamptz
);
create table public.bids (id uuid primary key, job_id uuid, provider_id uuid, status text);

-- Copied from 20261118140000_job_invitation_security.sql.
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
create function public.can_view_job(p_job uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.jobs j where j.id=p_job and (
  j.visibility='public' or j.requester_id=auth.uid()
  or public.job_invitation_active(j.id,auth.uid()) or public.job_awarded_to(j.id,auth.uid())
  or public.current_user_is_admin() or auth.role()='service_role'
 ));
$$;
\ir ../supabase/migrations/20261121093421_job_location_locality_only.sql

-- Requester 1; accepted provider 2; declined bidder 3; member with no bid 4.
-- A rural pin whose address reverse-geocoded to the locality only, hidden location ticked.
insert into public.jobs (id, requester_id, title, status, visibility, hide_exact_location, location_area, location_name, latitude, longitude, location_note, accepted_at) values
 ('00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000001', 'Fence', 'accepted', 'public', true, 'Kaukapakapa',
  'Kaukapakapa, New Zealand', -36.612345, 174.534567, 'Gate by the red shed', now()),
 ('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000001', 'Fence 2', 'accepted', 'public', false, 'Kaukapakapa',
  '120 Makarau Road, Kaukapakapa, New Zealand', -36.623456, 174.545678, 'Second gate', now());
insert into public.bids values
 ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000002', 'accepted'),
 ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000003', 'rejected'),
 ('00000000-0000-0000-0000-0000000000b3', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000002', 'accepted'),
 ('00000000-0000-0000-0000-0000000000b4', '00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-000000000003', 'pending');

create function pg_temp.job_as(p_uid text, p_job text) returns public.jobs_public language plpgsql as $$
declare r public.jobs_public;
begin
  perform set_config('test.uid', p_uid, true);
  select * into r from public.jobs_public where id = p_job::uuid;
  return r;
end $$;

do $$
declare r public.jobs_public; st text;
begin
  foreach st in array array['accepted','in_progress','completed'] loop
    update public.jobs set status = st;
    -- Accepted provider: full address, GPS and note on both jobs.
    r := pg_temp.job_as('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000a');
    assert r.location_exact and r.latitude = -36.612345 and r.longitude = 174.534567
      and r.location_name = 'Kaukapakapa, New Zealand' and r.location_note = 'Gate by the red shed', 'accepted provider exact (hidden job, '||st||')';
    r := pg_temp.job_as('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b');
    assert r.location_exact and r.location_name like '120 Makarau Road%' and r.location_note = 'Second gate', 'accepted provider exact ('||st||')';
    -- Declined / pending bidder: never exact.
    r := pg_temp.job_as('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000a');
    assert not r.location_exact and r.latitude is null and r.location_name is null and r.location_note is null, 'declined bidder: hidden job masked ('||st||')';
    r := pg_temp.job_as('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-00000000000b');
    assert not r.location_exact and r.latitude = -36.62 and r.location_name = 'Kaukapakapa' and r.location_note is null, 'pending bidder: approximate ('||st||')';
    -- Other member and guest: approximate only.
    r := pg_temp.job_as('00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-00000000000b');
    assert not r.location_exact and r.longitude = 174.55 and r.location_note is null, 'other member approximate ('||st||')';
    r := pg_temp.job_as('', '00000000-0000-0000-0000-00000000000b');
    assert not r.location_exact and r.location_name = 'Kaukapakapa' and r.location_note is null, 'guest approximate ('||st||')';
  end loop;
  -- Reopened job (provider withdrew, bid no longer accepted): back to approximate.
  update public.jobs set status = 'open', accepted_at = null;
  update public.bids set status = 'withdrawn' where id = '00000000-0000-0000-0000-0000000000b3';
  r := pg_temp.job_as('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000000b');
  assert not r.location_exact and r.location_note is null, 'withdrawn provider: approximate';
end $$;
rollback;
\echo 'accepted-provider-location: all assertions passed'
