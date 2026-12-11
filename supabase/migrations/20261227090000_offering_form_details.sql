-- E2E test (Dec 2026, Pat's fencing offering), PR 4: offering form.
--
--   services.working_hours    optional "Usual working hours", free text, <= 80
--   services.available_until  optional end of the season. The season start is
--                             the existing "Available from" (services.availability)
--                             or, with availability management on, its lead-time
--                             date: extended, not duplicated.
--
-- Pricing units need no schema change: "Per metre" is pricing_type 'per_unit'
-- with unit_label 'metre'; "Plus materials" is the existing materials 'estimate'.
--
-- Service area: the form now picks a town (the job form's town suggestions)
-- and saves its map point. Existing offerings whose free-text area has no map
-- point get one, best effort, from another offering with the same area name
-- that has one (offering points are already public, approximate discovery
-- points; job points are never used, they can be exact addresses). Anything
-- still unmatched is left for the provider: My offerings flags it.
begin;

alter table public.services
  add column if not exists working_hours text null,
  add column if not exists available_until date null;

alter table public.services drop constraint if exists services_working_hours_check;
alter table public.services add constraint services_working_hours_check
  check (working_hours is null or (char_length(working_hours) between 1 and 80 and working_hours !~ '[[:cntrl:]<>"]'));

-- Public view: same dynamic pattern as 20261201090000_listing_website_handoff.sql;
-- the new columns are left out of the generated list and appended at the end.
do $$ declare fields text; begin
  select string_agg(case
    when a.attname in ('latitude','longitude','service_latitude','service_longitude','location_note')
    then format('null::%s as %I',format_type(a.atttypid,a.atttypmod),a.attname)
    else format('s.%I',a.attname) end, ', ' order by a.attnum) into fields
  from pg_attribute a where a.attrelid = 'public.services'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('availability_enabled','availability_status','lead_time_type','lead_time_min_days',
                          'lead_time_max_days','lead_time_date','availability_message','availability_updated_at',
                          'website_url','payment_methods','working_hours','available_until');
  execute 'create or replace view public.services_public with (security_barrier=true) as select ' || fields || ',
    s.service_latitude::double precision as discovery_latitude,
    s.service_longitude::double precision as discovery_longitude, true as discovery_location_approximate,
    case when s.availability_enabled then s.availability_status else ''accepting_bookings'' end as availability_status,
    case when s.availability_enabled then s.lead_time_type else ''not_specified'' end as lead_time_type,
    case when s.availability_enabled then s.lead_time_min_days end as lead_time_min_days,
    case when s.availability_enabled then s.lead_time_max_days end as lead_time_max_days,
    case when s.availability_enabled then s.lead_time_date end as lead_time_date,
    case when s.availability_enabled then s.availability_message end as availability_message,
    case when s.availability_enabled then s.availability_updated_at end as availability_updated_at,
    s.availability_enabled,
    s.website_url,
    s.payment_methods,
    s.working_hours,
    s.available_until
    from public.services s where (s.is_active and s.closed_at is null) or s.provider_id=auth.uid()
    or public.can_read_listing_context(s.id)';
end $$;

-- Best-effort map points for free-text areas (see above). The point lives in
-- service_private_locations; the protect_listing_location trigger derives the
-- public, rounded services.service_latitude/longitude from it on update.
create temporary table offering_area_matches on commit drop as
select s.id, m.service_latitude, m.service_longitude
  from public.services s
  join public.service_private_locations p on p.service_id = s.id
  join (
    select distinct on (lower(btrim(location_name))) lower(btrim(location_name)) as area, service_latitude, service_longitude
      from public.services
     where service_latitude is not null and service_longitude is not null and btrim(coalesce(location_name, '')) <> ''
     order by lower(btrim(location_name)), created_at
  ) m on m.area = lower(btrim(s.location_name))
 where coalesce(p.latitude, p.service_latitude) is null and coalesce(p.longitude, p.service_longitude) is null;

update public.service_private_locations p
   set service_latitude = m.service_latitude, service_longitude = m.service_longitude
  from offering_area_matches m where p.service_id = m.id;
update public.services s set location_name = s.location_name
  from offering_area_matches m where s.id = m.id;

commit;
