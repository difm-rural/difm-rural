begin;
-- Public place names only. The original masked locality and discovery point
-- remain the sole base for distance calculations. Never copy private addresses.
alter table public.services add column service_towns text
  check (service_towns is null or (
    kind='service' and char_length(service_towns) between 1 and 180
    and service_towns ~ '^[A-Za-zĀāĒēĪīŌōŪū][A-Za-zĀāĒēĪīŌōŪū .’''-]*(, [A-Za-zĀāĒēĪīŌōŪū][A-Za-zĀāĒēĪīŌōŪū .’''-]*){0,9}$'
    and service_towns !~* '\m(road|rd|street|st|avenue|ave|lane|ln|drive|dr|highway|hwy|place|pl|crescent|cres|terrace|tce|close|court|ct|parade|grove|boulevard|blvd|quay|esplanade|motorway|way|row|mews)[. ]*(,|$)'
  ));

-- Append the column without exposing any other newly added table fields.
do $$ declare fields text; begin
  select string_agg(case
    when a.attname in ('latitude','longitude','service_latitude','service_longitude','location_note')
    then format('null::%s as %I',format_type(a.atttypid,a.atttypmod),a.attname)
    else format('s.%I',a.attname) end, ', ' order by a.attnum) into fields
  from pg_attribute a where a.attrelid = 'public.services_public'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('discovery_latitude','discovery_longitude','discovery_location_approximate',
                          'availability_enabled','availability_status','lead_time_type','lead_time_min_days',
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
    s.available_until, s.service_towns
    from public.services s where (s.is_active and s.closed_at is null) or s.provider_id=auth.uid()
    or public.can_read_listing_context(s.id)';
end $$;
commit;
