-- View counts for service listings, mirroring job_provider_views
-- (20260726180000_job_listing_performance.sql).
--
-- What a "view" means: a signed-in member, other than the listing's owner,
-- opened the listing's detail screen while it was live (is_active and not
-- closed; the same test as services_public). Each member counts once per
-- listing however often they open it (open_count records repeats, for us
-- only). Anonymous visitors and the owner never count.
--
-- Privacy: the table is not readable by clients. Owners only ever get
-- aggregate counts through get_service_listing_performance /
-- get_my_services_performance, never who viewed.
begin;

create table if not exists public.service_member_views (
  service_id uuid not null references public.services(id) on delete cascade,
  viewer_id uuid not null references public.profiles(id) on delete cascade,
  first_viewed_at timestamptz not null default now(),
  last_viewed_at timestamptz not null default now(),
  open_count integer not null default 1 check (open_count > 0),
  primary key (service_id, viewer_id)
);
create index if not exists service_member_views_recent
  on public.service_member_views (service_id, first_viewed_at);

alter table public.service_member_views enable row level security;
revoke all on public.service_member_views from anon, authenticated;

-- Record one open of a listing by the signed-in member. Returns true when it
-- counted, false when it was skipped (signed out, own listing, not live).
create or replace function public.record_service_view(p_service_id uuid)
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
  ) then
    return false;
  end if;

  insert into public.service_member_views (service_id, viewer_id)
  values (p_service_id, v_user_id)
  on conflict (service_id, viewer_id) do update
    set last_viewed_at = now(),
        open_count = public.service_member_views.open_count + 1;

  return true;
end;
$$;

revoke all on function public.record_service_view(uuid) from public;
grant execute on function public.record_service_view(uuid) to authenticated;

-- Per-listing counts for an owner. Aggregates only:
--   views_total  distinct members who opened the listing
--   views_7d     of those, members whose first open was in the last 7 days
--   enquiries    distinct members who sent a message about the listing
--                (job chat rows carrying service_id), excluding the owner
--   bookings     booking requests for the listing, excluding ones the
--                provider declined
create or replace function public.service_performance_rows(p_owner uuid, p_service_id uuid default null)
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer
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
           where b.service_id = s.id and b.status is distinct from 'declined')
    from public.services s
   where s.provider_id = p_owner
     and (p_service_id is null or s.id = p_service_id)
$$;
-- Internal helper: only the two owner-checked functions below call it.
revoke all on function public.service_performance_rows(uuid, uuid) from public, anon, authenticated;

create or replace function public.get_service_listing_performance(p_service_id uuid)
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer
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

-- The same counts for every listing the caller owns (My listings), in one call.
create or replace function public.get_my_services_performance()
returns table (
  service_id uuid,
  views_total integer,
  views_7d integer,
  enquiries integer,
  bookings integer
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

commit;
