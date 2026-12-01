-- Recently filled jobs, counted per category, for the Home summary
-- ("Buildings & Maintenance · 4"). Same filters as recently_filled_jobs
-- (20261121194225_filled_jobs_coarse_location.sql): public jobs that were
-- filled, house/farm sitting excluded, and the coarse 0.1-degree grid with a
-- 10 km minimum radius via filled_job_within. No area is required, since only
-- counts are returned.
begin;

create or replace function public.filled_jobs_by_category(
  p_lat double precision default null, p_lng double precision default null,
  p_radius_km integer default 50, p_days integer default 30)
returns table(category text, filled integer)
language sql stable security definer set search_path = public as $$
  select j.category, count(*)::int as filled
    from public.jobs j
   where j.visibility = 'public'
     and j.status in ('accepted','in_progress','cancellation_requested','completed')
     and j.accepted_at is not null
     and j.accepted_at >= now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 90))
     and nullif(btrim(j.category), '') is not null
     and lower(coalesce(j.category,'')) not in ('property & house sitting','animals & farm sitting')
     and public.filled_job_within(j.latitude, j.longitude, p_lat, p_lng, p_radius_km)
   group by j.category
   order by count(*) desc, j.category
   limit 8;
$$;

revoke all on function public.filled_jobs_by_category(double precision, double precision, int, int) from public;
grant execute on function public.filled_jobs_by_category(double precision, double precision, int, int) to anon, authenticated;

notify pgrst, 'reload schema';
commit;
