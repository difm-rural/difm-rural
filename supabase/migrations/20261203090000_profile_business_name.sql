-- Optional business name on a profile (shown on service listings only).
--
-- profiles.business_name: trimmed, 1–60 characters, or null. Listing cards
-- show it instead of the person's name; the listing page shows
-- "Business · Person". Jobs, offers, messages and reviews keep the person.
--
-- Read access follows the person's public name: profiles_public (anon and
-- authenticated) gains the column. Writes use the existing owner-only
-- profiles update policy; no new policy or grant is needed.
begin;

alter table public.profiles
  add column if not exists business_name text null;

alter table public.profiles drop constraint if exists profiles_business_name_check;
alter table public.profiles add constraint profiles_business_name_check
  check (business_name is null or (business_name = btrim(business_name) and char_length(business_name) between 1 and 60));

-- Same column list as 20260726150000_provider_availability.sql, with
-- business_name appended (CREATE OR REPLACE VIEW can only add columns at the end).
create or replace view public.profiles_public
  with (security_invoker = false) as
  select
    id,
    full_name,
    display_name,
    avatar_url,
    bio,
    skills,
    qualifications,
    region,
    primary_role,
    role,
    created_at,
    availability_status,
    availability_until,
    availability_updated_at,
    business_name
  from public.profiles;

grant select on public.profiles_public to anon, authenticated;

commit;
