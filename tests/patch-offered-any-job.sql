-- Disposable empty database only. Does not connect to difm.
-- 20261223090000_patch_offered_any_job.sql: "You offered" counts your offers
-- made this week on matching jobs, whatever the job's posted date (fence test:
-- an offer on "Top 2 paddocks", a hidden-location job, showed 0).
-- Run: psql -X -v ON_ERROR_STOP=1 -f tests/patch-offered-any-job.sql
\set ON_ERROR_STOP on
begin;
create schema auth;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
end $$;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
-- Capabilities: here a category's only capability is its own name.
create function public.category_capabilities(p_category text) returns text[] language sql immutable as $$ select array[p_category] $$;
create function public.rural_distance_km(a_lat numeric, a_lng numeric, b_lat numeric, b_lng numeric) returns numeric
  language sql immutable returns null on null input as $$
  select (6371 * 2 * asin(sqrt(power(sin(radians(b_lat - a_lat) / 2), 2)
         + cos(radians(a_lat)) * cos(radians(b_lat)) * power(sin(radians(b_lng - a_lng) / 2), 2))))::numeric $$;
create table public.profiles (id uuid primary key, latitude double precision, longitude double precision, skills text[]);
create table public.user_preferences (user_id uuid primary key, opportunity_radius_km integer);
create table public.jobs (
  id uuid primary key, requester_id uuid, title text, category text, status text, visibility text,
  hide_exact_location boolean default false, latitude numeric, longitude numeric,
  created_at timestamptz default now(), accepted_at timestamptz, date_to date,
  schedule_type text, scheduled_date text);
create table public.bids (id uuid primary key default gen_random_uuid(), job_id uuid, provider_id uuid, status text, created_at timestamptz default now());

-- Peter: Land & Vegetation, at the "Top 2 paddocks" point, 50 km radius.
insert into public.profiles values
  ('00000000-0000-0000-0000-0000000000a1', -36.66, 174.56, array['Land & Vegetation']),
  ('00000000-0000-0000-0000-0000000000b1', -36.66, 174.56, array['Land & Vegetation']);
insert into public.user_preferences values ('00000000-0000-0000-0000-0000000000a1', 50);
commit;

\ir ../supabase/migrations/20261214090000_provider_area_summary.sql
\ir ../supabase/migrations/20261223090000_patch_offered_any_job.sql

begin;
do $$
declare
  peter constant uuid := '00000000-0000-0000-0000-0000000000a1';
  rita constant uuid := '00000000-0000-0000-0000-0000000000b1';
  r record;
  ids uuid[];
begin
  insert into public.jobs (id, requester_id, title, category, status, visibility, hide_exact_location, latitude, longitude, created_at) values
    -- 1 Hidden location, posted today, Peter offered today (the fence-test case).
    ('00000000-0000-0000-0000-000000000001', rita, 'Top 2 paddocks', 'Land & Vegetation', 'open', 'public', true, -36.66, 174.56, now()),
    -- 2 Shown, posted 20 days ago, Peter offered today: counts in You offered.
    ('00000000-0000-0000-0000-000000000002', rita, 'Old gorse job', 'Land & Vegetation', 'open', 'public', false, -36.70, 174.60, now() - interval '20 days'),
    -- 3 Shown, nearby, new, no offer: New nearby + Need an offer.
    ('00000000-0000-0000-0000-000000000003', rita, 'New scrub job', 'Land & Vegetation', 'open', 'public', false, -36.65, 174.55, now() - interval '1 day'),
    -- 4 Outside radius (~200 km), Peter offered: excluded.
    ('00000000-0000-0000-0000-000000000004', rita, 'Far job', 'Land & Vegetation', 'open', 'public', false, -38.40, 175.20, now()),
    -- 5 Wrong category, nearby, Peter offered: excluded.
    ('00000000-0000-0000-0000-000000000005', rita, 'Water job', 'Water & Drainage', 'open', 'public', false, -36.66, 174.56, now()),
    -- 6 Peter's own job, nearby, new: excluded from every tile.
    ('00000000-0000-0000-0000-000000000006', peter, 'My own job', 'Land & Vegetation', 'open', 'public', false, -36.66, 174.56, now()),
    -- 7 Shown, old, Peter offered 10 days ago: not this week, and has an active offer (not Need an offer).
    ('00000000-0000-0000-0000-000000000007', rita, 'Last month job', 'Land & Vegetation', 'open', 'public', false, -36.66, 174.56, now() - interval '30 days'),
    -- 8 Hidden location, no offer from Peter: never counted anywhere.
    ('00000000-0000-0000-0000-000000000008', rita, 'Hidden, no offer', 'Land & Vegetation', 'open', 'public', true, -36.66, 174.56, now());
  insert into public.bids (job_id, provider_id, status, created_at) values
    ('00000000-0000-0000-0000-000000000001', peter, 'pending', now()),
    ('00000000-0000-0000-0000-000000000002', peter, 'pending', now()),
    ('00000000-0000-0000-0000-000000000004', peter, 'pending', now()),
    ('00000000-0000-0000-0000-000000000005', peter, 'pending', now()),
    ('00000000-0000-0000-0000-000000000007', peter, 'pending', now() - interval '10 days');

  perform set_config('test.uid', peter::text, true);
  select * into r from public.provider_area_summary(7);
  if r.offered <> 2 then raise exception 'You offered: hidden job (1) + older job (2) expected 2, got %', r.offered; end if;
  if r.new_nearby <> 1 then raise exception 'New nearby: only job 3 expected, got %', r.new_nearby; end if;
  if r.need_offer <> 1 then raise exception 'Need an offer: only job 3 expected, got %', r.need_offer; end if;

  select array_agg(x order by x) into ids from public.provider_area_job_ids('offered', 7) x;
  if ids is distinct from array['00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid] then
    raise exception 'offered ids: %', ids; end if;
  select array_agg(x) into ids from public.provider_area_job_ids('need_offer', 7) x;
  if ids is distinct from array['00000000-0000-0000-0000-000000000003'::uuid] then raise exception 'need_offer ids: %', ids; end if;

  -- Withdrawing an offer deletes it (change_pending_job_offer): it drops out of
  -- You offered, and the open job needs an offer again.
  delete from public.bids where job_id = '00000000-0000-0000-0000-000000000002' and provider_id = peter;
  select * into r from public.provider_area_summary(7);
  if r.offered <> 1 then raise exception 'after withdraw: You offered expected 1, got %', r.offered; end if;
  if r.need_offer <> 2 then raise exception 'after withdraw: Need an offer expected 2 (jobs 2, 3), got %', r.need_offer; end if;

  raise notice 'patch-offered-any-job: ok';
end $$;
rollback;
