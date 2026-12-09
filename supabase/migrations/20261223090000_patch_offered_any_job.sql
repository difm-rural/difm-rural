-- "Your patch this week": "You offered" counts your offers, not new jobs.
--
-- Fence test (Dec 2026): offering on "Top 2 paddocks" left "You offered" at 0.
-- Two rules caused that:
--   1. offered was is_new AND mine: only offers on jobs posted in the window
--      counted, so an offer on an older job never showed.
--   2. Jobs with a hidden exact location were left out of every tile (privacy:
--      a distance check against a hidden address could be used to pin it
--      down), and "Top 2 paddocks" hides its location.
--
-- Now (Paul, 10 Dec 2026; window stays the rolling p_days):
--   * offered    = you have an offer created in the window on a job in your
--                  patch, whatever the job's posted date. A withdrawn offer is
--                  deleted (change_pending_job_offer), so it drops out.
--                  Hidden-location jobs count here by category only: no
--                  distance check, so nothing about the address leaks (you
--                  already know the job; you offered on it).
--   * need_offer = open matching jobs with no active (pending / accepted)
--                  offer from you, any posted date. Never other providers'
--                  offers. Own jobs stay out (requester_id check).
--   * is_new / is_prev / missed: unchanged, and still never hidden jobs.
-- Same signature and columns, so provider_area_summary / provider_area_job_ids
-- only change how they read `offered`.

begin;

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
           coalesce(j.hide_exact_location, false) as hidden,
           coalesce(
             j.date_to,
             case when j.schedule_type = 'specific' and j.scheduled_date ~ '^\d{4}-\d{2}-\d{2}$'
                  then j.scheduled_date::date end
           ) as end_day,
           exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid) as mine,
           exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid
                     and b.status in ('pending', 'accepted')) as mine_active,
           exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid
                     and b.created_at >= box.new_from) as offered_in_window
      from public.jobs j, box
     where j.requester_id is distinct from p_uid
       and coalesce(j.visibility, 'public') = 'public'
       and j.category = any(p_categories)
       and (
         -- Location shown: inside your radius.
         (not coalesce(j.hide_exact_location, false)
          and j.latitude  between box.lat_min and box.lat_max
          and j.longitude between box.lng_min and box.lng_max
          and public.rural_distance_km(p_lat::numeric, p_lng::numeric,
                round(j.latitude, 2), round(j.longitude, 2)) <= p_radius_km)
         -- Location hidden: only a job you offered on in the window, no distance.
         or (coalesce(j.hide_exact_location, false)
             and exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid
                           and b.created_at >= box.new_from))
       )
  )
  select c.id,
         -- A job posted then withdrawn isn't local work, so cancelled jobs don't count as new.
         not c.hidden and c.status <> 'cancelled' and c.created_at >= box.new_from,
         not c.hidden and c.status <> 'cancelled' and c.created_at >= box.prev_from and c.created_at < box.new_from,
         c.offered_in_window,
         not c.hidden and not c.mine and (
           (c.status not in ('open', 'cancelled') and c.accepted_at >= box.new_from)
           or (c.status = 'open' and c.end_day >= box.day_from and c.end_day < current_date)
         ),
         not c.hidden and c.status = 'open' and not c.mine_active and (c.end_day is null or c.end_day >= current_date)
    from candidates c, box;
$$;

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
         count(*) filter (where pj.offered)::integer,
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
           when 'offered'    then pj.offered
           when 'need_offer' then pj.need_offer
           else false
         end
   limit 200;
end;
$$;

commit;
