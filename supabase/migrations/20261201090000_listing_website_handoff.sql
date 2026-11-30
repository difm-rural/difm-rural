-- Listing website handoff + payment methods.
--
-- A provider may send customers to their own website to book and pay.
-- Rural Connections still never handles payment (charter principle 7), and
-- messaging through Rural Connections stays available on every listing.
--
--   services.website_url      https:// only, at most 300 chars, or null
--   services.payment_methods  how the provider takes payment (display only)
--   service_website_clicks    one row per signed-in member per listing, like
--                             service_member_views; never readable by clients
--   website_clicks            added to the owner-only performance counts
begin;

-- 1a. Columns -----------------------------------------------------------------
alter table public.services
  add column if not exists website_url text null,
  add column if not exists payment_methods text[] not null default '{}';

alter table public.services drop constraint if exists services_website_url_check;
alter table public.services add constraint services_website_url_check
  check (website_url is null or (website_url like 'https://%' and char_length(website_url) <= 300));

alter table public.services drop constraint if exists services_payment_methods_check;
alter table public.services add constraint services_payment_methods_check
  check (payment_methods <@ array['cash','bank_transfer','card','invoice']::text[]);

-- 1b. Public view: same dynamic pattern as 20261126130000_optional_listing_availability.sql.
-- The new columns are excluded from the generated list and appended at the end,
-- because CREATE OR REPLACE VIEW can only add columns after the existing ones.
do $$ declare fields text; begin
  select string_agg(case
    when a.attname in ('latitude','longitude','service_latitude','service_longitude','location_note')
    then format('null::%s as %I',format_type(a.atttypid,a.atttypmod),a.attname)
    else format('s.%I',a.attname) end, ', ' order by a.attnum) into fields
  from pg_attribute a where a.attrelid = 'public.services'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('availability_enabled','availability_status','lead_time_type','lead_time_min_days',
                          'lead_time_max_days','lead_time_date','availability_message','availability_updated_at',
                          'website_url','payment_methods');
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
    s.payment_methods
    from public.services s where (s.is_active and s.closed_at is null) or s.provider_id=auth.uid()
    or public.can_read_listing_context(s.id)';
end $$;

-- 1c. Website clicks (mirrors service_member_views) ---------------------------
create table if not exists public.service_website_clicks (
  service_id uuid not null references public.services(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  first_clicked_at timestamptz not null default now(),
  last_clicked_at timestamptz not null default now(),
  click_count integer not null default 1 check (click_count > 0),
  primary key (service_id, viewer_id)
);

alter table public.service_website_clicks enable row level security;
revoke all on public.service_website_clicks from anon, authenticated;

-- 1d. Record a click to the provider's website by the signed-in member.
-- Returns true when it counted; false when signed out, own listing, not live,
-- or the listing has no website.
create or replace function public.record_service_website_click(p_service_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  perform public.refuse_assistant_token();
  if v_user_id is null then
    return false;
  end if;

  if not exists (
    select 1
      from public.services s
     where s.id = p_service_id
       and s.provider_id <> v_user_id
       and s.is_active
       and s.closed_at is null
       and s.website_url is not null
  ) then
    return false;
  end if;

  insert into public.service_website_clicks (service_id, viewer_id)
  values (p_service_id, v_user_id)
  on conflict (service_id, viewer_id) do update
    set last_clicked_at = now(),
        click_count = public.service_website_clicks.click_count + 1;

  return true;
end;
$$;

revoke all on function public.record_service_website_click(uuid) from public;
grant execute on function public.record_service_website_click(uuid) to authenticated;

-- 1e. Performance counts gain website_clicks (distinct members who clicked
-- through). The return type changes, so drop and recreate.
drop function if exists public.get_my_services_performance();
drop function if exists public.get_service_listing_performance(uuid);
drop function if exists public.service_performance_rows(uuid, uuid);

create function public.service_performance_rows(p_owner uuid, p_service_id uuid default null)
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer,
  website_clicks integer
)
language sql
stable
security definer
set search_path = public
as $$
  select s.id,
         (select count(*)::integer from public.service_member_views v where v.service_id = s.id),
         (select count(*)::integer from public.service_member_views v
           where v.service_id = s.id and v.first_viewed_at >= now() - interval '7 days'),
         (select count(distinct m.sender_id)::integer from public.messages m
           where m.service_id = s.id and m.sender_id <> s.provider_id),
         (select count(*)::integer from public.bookings b
           where b.service_id = s.id and b.status is distinct from 'declined'),
         (select count(*)::integer from public.service_website_clicks c where c.service_id = s.id)
    from public.services s
   where s.provider_id = p_owner
     and (p_service_id is null or s.id = p_service_id)
$$;
-- Internal helper: only the two owner-checked functions below call it.
revoke all on function public.service_performance_rows(uuid, uuid) from public, anon, authenticated;

create function public.get_service_listing_performance(p_service_id uuid)
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer,
  website_clicks integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.refuse_assistant_token();
  if auth.uid() is null or not exists (
    select 1 from public.services s where s.id = p_service_id and s.provider_id = auth.uid()
  ) then
    raise exception 'Not authorised';
  end if;
  return query select * from public.service_performance_rows(auth.uid(), p_service_id);
end;
$$;

revoke all on function public.get_service_listing_performance(uuid) from public;
grant execute on function public.get_service_listing_performance(uuid) to authenticated;

create function public.get_my_services_performance()
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer,
  website_clicks integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform public.refuse_assistant_token();
  if auth.uid() is null then
    raise exception 'Not authorised';
  end if;
  return query select * from public.service_performance_rows(auth.uid(), null);
end;
$$;

revoke all on function public.get_my_services_performance() from public;
grant execute on function public.get_my_services_performance() to authenticated;

notify pgrst, 'reload schema';
commit;
