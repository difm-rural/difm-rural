-- Booking location privacy, enforced in the database (same rule as jobs).
--
-- Before: bookings.location_name / latitude / longitude / location_note held
-- the requester's exact address and pin, and "Users can view their bookings"
-- let the provider read them from the moment the request was sent, so any
-- provider who received a request (pending, quote sent, declined, withdrawn)
-- had the exact address.
--
-- After:
--   * bookings keeps only the approximate area: location_name -> the locality
--     (public.locality_from_address), latitude/longitude rounded to 2 dp
--     (~1 km), location_note -> null. That is what every direct select of
--     bookings returns, to everyone, including realtime payloads and embeds.
--   * The exact values live in public.booking_private_locations, readable only
--     by the requester, by the provider once the booking is confirmed
--     (confirmed / in_progress / awaiting_completion / completed /
--     cancellation_requested, the same list as the listing's private location
--     and shared/bookingLocation.ts) and by admins. Never through an OAuth
--     assistant token (the read-only AI connector), like the property map.
--   * New bookings: a BEFORE INSERT trigger moves the exact values into the
--     private table and stores the approximate ones on the booking. Location
--     fields cannot change after creation (bookings guard), so only a
--     service-role / SQL edit reaches the UPDATE branch; it does the same.
--
-- Jobs need no change: since 20261121093421 jobs_public returns the exact
-- location only to the requester and the awarded provider (and admins), and
-- raw jobs rows are readable only by those two. tests/location-privacy.sql
-- checks both tables for every role.
begin;
lock table public.bookings in share row exclusive mode;

create table public.booking_private_locations (
 booking_id uuid primary key references public.bookings(id) on delete cascade deferrable initially deferred,
 location_name text, latitude numeric, longitude numeric, location_note text
);
alter table public.booking_private_locations enable row level security;
revoke all on table public.booking_private_locations from public, anon, authenticated;
grant select on table public.booking_private_locations to authenticated;

create function public.can_read_booking_location(p_booking uuid) returns boolean
language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.bookings b where b.id=p_booking and (
  b.requester_id=auth.uid()
  or (b.provider_id=auth.uid() and b.status in ('confirmed','in_progress','awaiting_completion','completed','cancellation_requested'))))
$$;
revoke all on function public.can_read_booking_location(uuid) from public, anon;
grant execute on function public.can_read_booking_location(uuid) to authenticated;

create policy "Requester or confirmed provider reads booking location" on public.booking_private_locations
 for select to authenticated using (public.can_read_booking_location(booking_id) or public.current_user_is_admin());
create policy "Assistants cannot read booking locations" on public.booking_private_locations
 as restrictive for select to public using (not public.is_assistant_token());

-- Backfill before the trigger exists, so the masking update below does not
-- overwrite the private copy with the approximate values.
insert into public.booking_private_locations (booking_id, location_name, latitude, longitude, location_note)
select id, location_name, latitude, longitude, location_note from public.bookings
 where location_name is not null or latitude is not null or longitude is not null or location_note is not null;
update public.bookings set location_name=public.locality_from_address(location_name),
 latitude=round(latitude,2), longitude=round(longitude,2), location_note=null
 where location_name is not null or latitude is not null or longitude is not null or location_note is not null;

create function public.protect_booking_location() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='UPDATE' and (new.location_name,new.latitude,new.longitude,new.location_note)
    is not distinct from (old.location_name,old.latitude,old.longitude,old.location_note) then
  return new;
 end if;
 if new.location_name is not null or new.latitude is not null or new.longitude is not null or new.location_note is not null then
  insert into public.booking_private_locations (booking_id, location_name, latitude, longitude, location_note)
  values (new.id, new.location_name, new.latitude, new.longitude, new.location_note)
  on conflict (booking_id) do update set location_name=excluded.location_name, latitude=excluded.latitude,
   longitude=excluded.longitude, location_note=excluded.location_note
  -- An INSERT retry (same id) never overwrites an existing private row.
  where tg_op='UPDATE';
 end if;
 new.location_name:=public.locality_from_address(new.location_name);
 new.latitude:=round(new.latitude,2);
 new.longitude:=round(new.longitude,2);
 new.location_note:=null;
 return new;
end $$;
revoke all on function public.protect_booking_location() from public, anon, authenticated;
create trigger protect_booking_location before insert or update on public.bookings
 for each row execute function public.protect_booking_location();

comment on table public.booking_private_locations is 'Exact booking address/pin/note: requester, provider once confirmed, admins. Written only by the protect_booking_location trigger.';
comment on column public.bookings.location_name is 'Approximate area only (locality). Exact address: booking_private_locations.';
notify pgrst, 'reload schema';
commit;
