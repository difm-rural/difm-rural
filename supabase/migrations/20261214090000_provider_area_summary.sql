-- "Your patch this week": a privacy-safe weekly summary of matching jobs near a
-- provider, for the Home card (My Work), plus the job ids behind its three
-- tappable stats so the Jobs board can filter to them.
--
-- Matching mirrors the opportunity alerts (20260726120000):
--   * location   profiles.latitude / longitude
--   * radius     user_preferences.opportunity_radius_km (40 km when there's no row)
--   * categories derived from profiles.skills (level-2 capabilities) via
--                public.category_capabilities(category)
--   * distance   public.rural_distance_km (haversine; PostGIS isn't enabled)
--
-- Privacy:
--   * Aggregates only from provider_area_summary: no user ids, offer amounts or
--     who offered. provider_area_job_ids returns job ids only, and only for jobs
--     the board can already show.
--   * "Need an offer" means open matching jobs the caller hasn't offered on. It
--     never uses other providers' offer counts (the board keeps those private).
--   * Distance uses the same 2-dp (~1 km) rounded point jobs_public shows, and
--     jobs with a hidden exact location are left out entirely, so moving your
--     profile point can't be used to pin down a hidden address.
--
-- "Missed" = awarded to someone else in the window (jobs.accepted_at), or went
-- stale in the window (date_to, or a specific scheduled_date, passed while still
-- open), with no offer from the caller. Jobs have no cancelled_at, and a
-- cancellation isn't a missed chance, so cancelled jobs don't count.

begin;

-- ─── Indexes ──────────────────────────────────────────────────────────────────
create index if not exists jobs_status_created_at_idx on public.jobs (status, created_at desc);
create index if not exists jobs_lat_lng_idx on public.jobs (latitude, longitude)
  where latitude is not null and longitude is not null;
create index if not exists jobs_accepted_at_idx on public.jobs (accepted_at)
  where accepted_at is not null;
create index if not exists bids_provider_id_created_at_idx on public.bids (provider_id, created_at desc);
create index if not exists bids_job_id_idx on public.bids (job_id);

-- ─── Categories a provider works in (from their capabilities) ─────────────────
create or replace function public.provider_patch_categories(p_skills text[])
returns text[]
language sql
immutable
set search_path = public
as $$
  select coalesce(array_agg(c order by ord), '{}'::text[])
    from unnest(array[
      'Fencing & Gates', 'Animals & Farm Sitting', 'Water & Drainage',
      'Spraying & Pest Control', 'Land & Vegetation', 'Cropping, Hay & Feed',
      'Earthworks & Driveways', 'Machinery & Repairs', 'Buildings & Maintenance',
      'Transport & Delivery', 'Property & House Sitting', 'General Rural Help'
    ]) with ordinality as t(c, ord)
   where coalesce(p_skills, '{}'::text[]) && public.category_capabilities(c);
$$;

-- ─── Per-job flags inside a patch (internal; never granted to clients) ────────
create or replace function public.provider_patch_jobs(
  p_uid uuid,
  p_lat double precision,
  p_lng double precision,
  p_radius_km integer,
  p_categories text[],
  p_days integer
)
returns table(job_id uuid, is_new boolean, is_prev boolean, offered boolean, missed boolean, need_offer boolean)
language sql
stable
security definer
set search_path = public
as $$
  with box as (
    -- Bounding box (plus slack for the 2-dp rounding) so the lat/lng index can
    -- narrow the scan before the haversine check.
    select (p_lat - p_radius_km / 111.0 - 0.01)::numeric as lat_min,
           (p_lat + p_radius_km / 111.0 + 0.01)::numeric as lat_max,
           (p_lng - p_radius_km / (111.32 * greatest(cos(radians(p_lat)), 0.01)) - 0.01)::numeric as lng_min,
           (p_lng + p_radius_km / (111.32 * greatest(cos(radians(p_lat)), 0.01)) + 0.01)::numeric as lng_max,
           now() - make_interval(days => p_days)     as new_from,
           now() - make_interval(days => 2 * p_days) as prev_from,
           current_date - p_days                     as day_from
  ),
  candidates as (
    select j.id, j.status, j.created_at, j.accepted_at,
           coalesce(
             j.date_to,
             case when j.schedule_type = 'specific' and j.scheduled_date ~ '^\d{4}-\d{2}-\d{2}$'
                  then j.scheduled_date::date end
           ) as end_day,
           exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid) as mine
      from public.jobs j, box
     where j.requester_id is distinct from p_uid
       and coalesce(j.visibility, 'public') = 'public'
       and not coalesce(j.hide_exact_location, false)
       and j.category = any(p_categories)
       and j.latitude  between box.lat_min and box.lat_max
       and j.longitude between box.lng_min and box.lng_max
       and public.rural_distance_km(p_lat::numeric, p_lng::numeric,
             round(j.latitude, 2), round(j.longitude, 2)) <= p_radius_km
  )
  select c.id,
         -- A job posted then withdrawn isn't local work, so cancelled jobs don't count as new.
         c.status <> 'cancelled' and c.created_at >= box.new_from,
         c.status <> 'cancelled' and c.created_at >= box.prev_from and c.created_at < box.new_from,
         c.mine,
         not c.mine and (
           (c.status not in ('open', 'cancelled') and c.accepted_at >= box.new_from)
           or (c.status = 'open' and c.end_day >= box.day_from and c.end_day < current_date)
         ),
         c.status = 'open' and not c.mine and (c.end_day is null or c.end_day >= current_date)
    from candidates c, box;
$$;

-- ─── The caller's patch: point, radius (widened on a quiet week), categories ──
create or replace function public.provider_patch_scope(p_uid uuid, p_days integer)
returns table(scope_lat double precision, scope_lng double precision, scope_radius_km integer,
              scope_widened boolean, scope_categories text[])
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_lat double precision;
  v_lng double precision;
  v_skills text[];
  v_radius integer;
  v_categories text[];
  v_widened boolean := false;
  v_busy integer;
begin
  select p.latitude, p.longitude, p.skills into v_lat, v_lng, v_skills
    from public.profiles p where p.id = p_uid;
  select pref.opportunity_radius_km into v_radius
    from public.user_preferences pref where pref.user_id = p_uid;
  v_radius := coalesce(v_radius, 40);
  v_categories := public.provider_patch_categories(v_skills);

  -- Sparse-data fallback: fewer than 2 (new + need an offer) → double the radius, cap 120 km.
  if v_lat is not null and v_lng is not null and cardinality(v_categories) > 0 and v_radius < 120 then
    select count(*) filter (where pj.is_new) + count(*) filter (where pj.need_offer)
      into v_busy
      from public.provider_patch_jobs(p_uid, v_lat, v_lng, v_radius, v_categories, p_days) pj;
    if v_busy < 2 then
      v_radius := least(v_radius * 2, 120);
      v_widened := true;
    end if;
  end if;

  return query select v_lat, v_lng, v_radius, v_widened, v_categories;
end;
$$;

-- ─── RPC: the Home card's numbers ─────────────────────────────────────────────
create or replace function public.provider_area_summary(p_days integer default 7)
returns table(
  new_nearby integer,
  offered integer,
  missed integer,
  need_offer integer,
  prev_new_nearby integer,
  radius_km_used integer,
  radius_widened boolean,
  categories text[],
  is_active boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 60);
  s record;
begin
  if v_uid is null then
    raise exception 'Sign in to see your area summary' using errcode = '42501';
  end if;

  select * into s from public.provider_patch_scope(v_uid, v_days);

  return query
  select count(*) filter (where pj.is_new)::integer,
         count(*) filter (where pj.is_new and pj.offered)::integer,
         count(*) filter (where pj.missed)::integer,
         count(*) filter (where pj.need_offer)::integer,
         count(*) filter (where pj.is_prev)::integer,
         s.scope_radius_km,
         s.scope_widened,
         s.scope_categories,
         cardinality(s.scope_categories) > 0
           or exists (select 1 from public.bids b
                       where b.provider_id = v_uid
                         and b.created_at >= now() - interval '60 days')
    from public.provider_patch_jobs(v_uid, s.scope_lat, s.scope_lng, s.scope_radius_km,
                                    s.scope_categories, v_days) pj;
end;
$$;

-- ─── RPC: job ids behind a stat, for the Jobs board filter ────────────────────
-- p_kind: 'new' | 'offered' | 'need_offer'. Same radius as the summary.
create or replace function public.provider_area_job_ids(p_kind text, p_days integer default 7)
returns setof uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_days integer := least(greatest(coalesce(p_days, 7), 1), 60);
  s record;
begin
  if v_uid is null then
    raise exception 'Sign in to see jobs near you' using errcode = '42501';
  end if;

  select * into s from public.provider_patch_scope(v_uid, v_days);

  return query
  select pj.job_id
    from public.provider_patch_jobs(v_uid, s.scope_lat, s.scope_lng, s.scope_radius_km,
                                    s.scope_categories, v_days) pj
   where case p_kind
           when 'new'        then pj.is_new
           when 'offered'    then pj.is_new and pj.offered
           when 'need_offer' then pj.need_offer
           else false
         end
   limit 200;
end;
$$;

-- ─── Grants: the two RPCs to signed-in users only; helpers to nobody ──────────
revoke all on function public.provider_patch_categories(text[]) from public, anon, authenticated;
revoke all on function public.provider_patch_jobs(uuid, double precision, double precision, integer, text[], integer) from public, anon, authenticated;
revoke all on function public.provider_patch_scope(uuid, integer) from public, anon, authenticated;
revoke all on function public.provider_area_summary(integer) from public, anon;
revoke all on function public.provider_area_job_ids(text, integer) from public, anon;
grant execute on function public.provider_area_summary(integer) to authenticated;
grant execute on function public.provider_area_job_ids(text, integer) to authenticated;

commit;
