-- A hidden pin cannot be tested at arbitrary radii. Reuse local matches
-- already visible to this provider. A nationwide or distant saved search
-- alone isn't evidence of a local job. UNION keeps overlapping alerts unique.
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
  local_matches as (
    select m.job_id from public.opportunity_matches m
     where m.provider_id = p_uid
    union
    select sm.job_id
      from public.saved_interest_matches sm
      join public.saved_interests i on i.id = sm.saved_interest_id and i.user_id = sm.user_id
     where sm.user_id = p_uid and i.active and i.frequency <> 'off'
       and i.updated_at <= sm.created_at
       and i.radius_km is not null and i.latitude is not null and i.longitude is not null
       -- Only compare the provider's two search centres, never the job pin.
       -- Allow for rounding between profile and saved-search coordinates (10 m precision).
       and i.radius_km + round(public.rural_distance_km(
             p_lat::numeric, p_lng::numeric, i.latitude, i.longitude)::numeric, 2) <= p_radius_km
  ),
  candidates as (
    select j.id, j.status, j.created_at, j.accepted_at,
           (not coalesce(j.hide_exact_location, false) or local.job_id is not null) as nearby,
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
      from public.jobs j
      left join local_matches local on local.job_id = j.id and j.status = 'open'
        and p_lat is not null and p_lng is not null
      cross join box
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
         -- Preserve the independent offer history even without a match.
         or (local.job_id is not null and coalesce(j.hide_exact_location, false))
         or (coalesce(j.hide_exact_location, false)
             and exists (select 1 from public.bids b where b.job_id = j.id and b.provider_id = p_uid
                           and b.created_at >= box.new_from))
       )
  )
  select c.id,
         -- A job posted then withdrawn isn't local work, so cancelled jobs don't count as new.
         c.nearby and c.status <> 'cancelled' and c.created_at >= box.new_from,
         c.nearby and c.status <> 'cancelled' and c.created_at >= box.prev_from and c.created_at < box.new_from,
         c.offered_in_window,
         c.nearby and not c.mine and (
           (c.status not in ('open', 'cancelled') and c.accepted_at >= box.new_from)
           or (c.status = 'open' and c.end_day >= box.day_from and c.end_day < current_date)
         ),
         c.nearby and c.status = 'open' and not c.mine_active and (c.end_day is null or c.end_day >= current_date)
    from candidates c, box;
$$;

revoke all on function public.provider_patch_jobs(uuid,double precision,double precision,integer,text[],integer)
  from public,anon,authenticated;

commit;
