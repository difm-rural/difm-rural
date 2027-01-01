-- Production-readiness: security-invoker public views, private location/PII
-- tables, and a pinned search_path on the remaining mutable functions.
--
-- jobs_public, profiles_public and job_questions_public ran as security definer
-- because the base tables hide rows the views must still project. An invoker
-- view uses the caller's rights, so exact job locations and owner-only profile
-- fields move to private tables first (the booking_private_locations pattern).
-- Raw jobs rows then hold only the coarse public area.

begin;

-- Pin search_path without rewriting bodies that still use public names.
alter function public.category_capabilities(text) set search_path = public, pg_temp;
alter function public.enforce_job_question_update_rules() set search_path = public, pg_temp;
alter function public.provider_is_available(public.profiles) set search_path = public, pg_temp;
alter function public.rural_distance_km(numeric, numeric, numeric, numeric) set search_path = public, pg_temp;
alter function public.saved_interest_matches_job(public.saved_interests, public.jobs) set search_path = public, pg_temp;
alter function public.arrival_expected_finish(timestamptz, timestamptz, timestamptz) set search_path = public, pg_temp;
alter function public.job_payment_line(numeric, text, text) set search_path = public, pg_temp;
alter function public.job_requested_day_note(text, text, date, date, date) set search_path = public, pg_temp;

-- Clients never call these directly; matching and confirm flows run as definer.
revoke execute on function public.category_capabilities(text) from public, anon, authenticated;
revoke execute on function public.enforce_job_question_update_rules() from public, anon, authenticated;
revoke execute on function public.provider_is_available(public.profiles) from public, anon, authenticated;
revoke execute on function public.rural_distance_km(numeric, numeric, numeric, numeric) from public, anon, authenticated;
revoke execute on function public.saved_interest_matches_job(public.saved_interests, public.jobs) from public, anon, authenticated;
revoke execute on function public.arrival_expected_finish(timestamptz, timestamptz, timestamptz) from public, anon, authenticated;
revoke execute on function public.job_payment_line(numeric, text, text) from public, anon, authenticated;
revoke execute on function public.job_requested_day_note(text, text, date, date, date) from public, anon, authenticated;

-- ── Exact job locations ─────────────────────────────────────────────────
create table public.job_private_locations (
  job_id uuid primary key references public.jobs(id) on delete cascade deferrable initially deferred,
  location_name text,
  latitude numeric,
  longitude numeric,
  location_note text,
  area_polygon jsonb
);
alter table public.job_private_locations enable row level security;
revoke all on table public.job_private_locations from public, anon, authenticated;
grant select on table public.job_private_locations to anon, authenticated;

create policy "Job location readers" on public.job_private_locations
  for select to authenticated
  using (public.can_see_job_location(job_id) or public.current_user_is_admin());
create policy "Assistants cannot read job locations" on public.job_private_locations
  as restrictive for select to public using (not public.is_assistant_token());
create policy "Assistants cannot insert job locations" on public.job_private_locations
  as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update job locations" on public.job_private_locations
  as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy "Assistants cannot delete job locations" on public.job_private_locations
  as restrictive for delete to public using (not public.is_assistant_token());

insert into public.job_private_locations (job_id, location_name, latitude, longitude, location_note, area_polygon)
select id, location_name, latitude, longitude, location_note, area_polygon
  from public.jobs
 where location_name is not null or latitude is not null or longitude is not null
    or location_note is not null or area_polygon is not null;

update public.jobs j set
  location_name = case when j.hide_exact_location then null
    else coalesce(nullif(btrim(j.location_area), ''), public.locality_from_address(p.location_name)) end,
  latitude = case when j.hide_exact_location then null else round(p.latitude, 2) end,
  longitude = case when j.hide_exact_location then null else round(p.longitude, 2) end,
  location_note = null,
  area_polygon = null
from public.job_private_locations p
where p.job_id = j.id;

create function public.protect_job_location()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  prior public.job_private_locations;
begin
  select * into prior from public.job_private_locations where job_id = new.id;

  if tg_op = 'INSERT' then
    if prior.job_id is null and (
      new.location_name is not null or new.latitude is not null or new.longitude is not null
      or new.location_note is not null or new.area_polygon is not null
    ) then
      insert into public.job_private_locations (job_id, location_name, latitude, longitude, location_note, area_polygon)
      values (new.id, new.location_name, new.latitude, new.longitude, new.location_note, new.area_polygon)
      on conflict (job_id) do nothing;
    end if;
  elsif prior.job_id is null or (
    new.location_name is distinct from old.location_name
    or new.latitude is distinct from old.latitude
    or new.longitude is distinct from old.longitude
    or new.location_note is distinct from old.location_note
    or new.area_polygon is distinct from old.area_polygon
  ) then
    -- A re-save of the already-masked public row must not replace the exact copy.
    if prior.job_id is not null
       and new.location_name is not distinct from old.location_name
       and new.latitude is not distinct from old.latitude
       and new.longitude is not distinct from old.longitude
       and new.location_note is not distinct from old.location_note
       and new.area_polygon is not distinct from old.area_polygon then
      null;
    elsif new.location_name is not null or new.latitude is not null or new.longitude is not null
       or new.location_note is not null or new.area_polygon is not null then
      insert into public.job_private_locations (job_id, location_name, latitude, longitude, location_note, area_polygon)
      values (new.id, new.location_name, new.latitude, new.longitude, new.location_note, new.area_polygon)
      on conflict (job_id) do update set
        location_name = excluded.location_name,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        location_note = excluded.location_note,
        area_polygon = excluded.area_polygon;
    end if;
  end if;

  select * into prior from public.job_private_locations where job_id = new.id;
  if prior.job_id is null then
    return new;
  end if;

  if new.hide_exact_location then
    new.location_name := null;
    new.latitude := null;
    new.longitude := null;
  else
    new.location_name := coalesce(nullif(btrim(new.location_area), ''), public.locality_from_address(prior.location_name));
    new.latitude := round(prior.latitude, 2);
    new.longitude := round(prior.longitude, 2);
  end if;
  new.location_note := null;
  new.area_polygon := null;
  return new;
end;
$$;
revoke all on function public.protect_job_location() from public, anon, authenticated;

create trigger protect_job_location
  before insert or update on public.jobs
  for each row execute function public.protect_job_location();

-- Invoker jobs_public must read the masked jobs row. Exact values stay private.
-- Changing these tables re-runs the assistant-access gate, which also requires
-- member roles not to hold TRUNCATE.
revoke truncate on table public.jobs, public.profiles, public.job_questions from anon, authenticated;
drop policy if exists "Assistants cannot read raw jobs" on public.jobs;

-- Paused jobs, and jobs cancelled after a pause, stay off the marketplace.
-- This predicate reads job_pauses, which members cannot select directly.
create function public.can_view_listed_job(p_job uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.jobs j
     where j.id = p_job
       and case
         when j.status = 'paused' then
           not public.is_assistant_token()
           and (
             j.requester_id = auth.uid()
             or exists (
               select 1
                 from public.job_pauses p
                 join public.bids b on b.job_id = p.job_id
                where p.job_id = j.id
                  and b.provider_id = auth.uid()
                  and p.responses ->> b.id::text in ('asked', 'confirmed', 'declined')
             )
           )
         when j.status = 'cancelled' and exists (
           select 1
             from public.job_pauses p
            where p.job_id = j.id
              and p.outcome in ('closed', 'relisted')
         ) then
           j.requester_id = auth.uid()
           and not public.is_assistant_token()
         else public.can_view_job(j.id)
       end
  );
$$;
revoke all on function public.can_view_listed_job(uuid) from public;
grant execute on function public.can_view_listed_job(uuid) to anon, authenticated, service_role;

create policy "Audience reads masked jobs" on public.jobs
  for select to anon, authenticated
  using (public.can_view_listed_job(id));

-- Matching keeps using the exact pin, including jobs whose public area is hidden.
create or replace function public.saved_interest_matches_job(
  interest public.saved_interests,
  job public.jobs
)
returns boolean
language sql
stable
parallel safe
set search_path = public, pg_temp
as $$
  select
    interest.active
    and interest.frequency <> 'off'
    and job.status = 'open'
    and coalesce(job.visibility, 'public') = 'public'
    and job.requester_id <> interest.user_id
    and (interest.category is null or job.category = interest.category)
    and (
      interest.capability is null
      or interest.capability = any(coalesce(job.required_capabilities, '{}'))
      or interest.capability = any(public.category_capabilities(job.category))
    )
    and (
      nullif(trim(interest.query), '') is null
      or to_tsvector(
        'english',
        concat_ws(' ', job.title, job.description, job.category, job.location_name)
      ) @@ websearch_to_tsquery('english', trim(interest.query))
    )
    and (
      interest.recurring_work is null
      or concat_ws(' ', job.title, job.description, job.category)
          ilike '%' || interest.recurring_work || '%'
    )
    and (
      interest.radius_km is null
      or public.rural_distance_km(
        interest.latitude, interest.longitude,
        (select p.latitude from public.job_private_locations p where p.job_id = job.id),
        (select p.longitude from public.job_private_locations p where p.job_id = job.id)
      ) <= interest.radius_km
    );
$$;
revoke execute on function public.saved_interest_matches_job(public.saved_interests, public.jobs) from public, anon, authenticated;

create or replace view public.opportunity_candidates
  with (security_invoker = false) as
  select j.id as job_id,
    p.id as provider_id,
    pref.opportunity_alert_mode,
    pref.opportunity_radius_km,
    public.rural_distance_km(p.latitude, p.longitude, loc.latitude, loc.longitude) as distance_km,
    least(100, 70 +
      case when cardinality(j.required_capabilities) > 0 then 15 else 0 end +
      case when cardinality(j.equipment_requirements) > 0 then 5 else 0 end +
      case when cardinality(j.licence_requirements) > 0 then 10 else 0 end) as score,
    array_remove(array[
      ('Matches your ' || coalesce((
        select lower(skill.skill)
          from unnest(coalesce(p.skills, '{}'::text[])) skill(skill)
         where skill.skill = any (
           case when cardinality(j.required_capabilities) > 0 then j.required_capabilities
                else public.category_capabilities(j.category) end)
         limit 1), lower(j.category))) || ' capability',
      pref.opportunity_radius_km || ' km travel area',
      case p.availability_status
        when 'available_now' then 'Available now'
        when 'available_this_week' then 'Available this week'
        when 'limited' then 'Limited availability'
        else null end
    ], null) as reasons
  from public.jobs j
  join public.job_private_locations loc on loc.job_id = j.id
  join public.profiles p on p.id <> j.requester_id
  join public.user_preferences pref on pref.user_id = p.id
  cross join lateral (
    select public.rural_distance_km(p.latitude, p.longitude, loc.latitude, loc.longitude) as km
  ) d
  where j.status = 'open'
    and coalesce(j.visibility, 'public') = 'public'
    and coalesce(p.primary_role, p.role, 'requester') = any (array['provider', 'both'])
    and pref.opportunity_alert_mode = any (array['instant', 'daily'])
    and pref.opportunity_available
    and public.provider_is_available(p.*)
    and p.latitude is not null and p.longitude is not null
    and loc.latitude is not null and loc.longitude is not null
    and d.km <= pref.opportunity_radius_km::numeric
    and (
      (cardinality(j.required_capabilities) > 0 and coalesce(p.skills, '{}'::text[]) && j.required_capabilities)
      or (cardinality(j.required_capabilities) = 0 and coalesce(p.skills, '{}'::text[]) && public.category_capabilities(j.category))
    )
    and (j.schedule_type <> 'specific' or j.scheduled_date is null or j.scheduled_date::date >= current_date)
    and (j.date_to is null or j.date_to >= current_date)
    and not exists (
      select 1 from unnest(j.equipment_requirements) required(required)
       where not exists (
         select 1 from unnest(coalesce(p.equipment, '{}'::text[])) supplied(supplied)
          where lower(trim(both from supplied.supplied)) = lower(trim(both from required.required))
       )
    )
    and not exists (
      select 1 from unnest(j.licence_requirements) required(required)
       where not exists (
         select 1 from unnest(coalesce(p.qualifications, '{}'::text[])) supplied(supplied)
          where lower(trim(both from supplied.supplied)) = lower(trim(both from required.required))
       )
    );
revoke all on public.opportunity_candidates from anon, authenticated;

-- ── Owner-only profile fields ───────────────────────────────────────────
create table public.profile_private (
  id uuid primary key references public.profiles(id) on delete cascade,
  phone text,
  address text,
  latitude numeric,
  longitude numeric,
  is_admin boolean not null default false,
  onboarding_completed boolean,
  equipment text[],
  availability_prompted_at timestamptz,
  allow_recommendations boolean
);
alter table public.profile_private enable row level security;
revoke all on table public.profile_private from public, anon, authenticated;
grant select on table public.profile_private to authenticated;

create policy "Owners read own private profile" on public.profile_private
  for select to authenticated using (id = (select auth.uid()));
create policy "Assistants cannot read private profiles" on public.profile_private
  as restrictive for select to public using (not public.is_assistant_token());
create policy "Assistants cannot insert private profiles" on public.profile_private
  as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update private profiles" on public.profile_private
  as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy "Assistants cannot delete private profiles" on public.profile_private
  as restrictive for delete to public using (not public.is_assistant_token());

insert into public.profile_private (
  id, phone, address, latitude, longitude, is_admin, onboarding_completed,
  equipment, availability_prompted_at, allow_recommendations
)
select id, phone, address, latitude, longitude, coalesce(is_admin, false), onboarding_completed,
       equipment, availability_prompted_at, allow_recommendations
  from public.profiles;

create function public.sync_profile_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profile_private (
    id, phone, address, latitude, longitude, is_admin, onboarding_completed,
    equipment, availability_prompted_at, allow_recommendations
  ) values (
    new.id, new.phone, new.address, new.latitude, new.longitude, coalesce(new.is_admin, false),
    new.onboarding_completed, new.equipment, new.availability_prompted_at, new.allow_recommendations
  )
  on conflict (id) do update set
    phone = excluded.phone,
    address = excluded.address,
    latitude = excluded.latitude,
    longitude = excluded.longitude,
    is_admin = excluded.is_admin,
    onboarding_completed = excluded.onboarding_completed,
    equipment = excluded.equipment,
    availability_prompted_at = excluded.availability_prompted_at,
    allow_recommendations = excluded.allow_recommendations;
  return new;
end;
$$;
revoke all on function public.sync_profile_private() from public, anon, authenticated;
create trigger sync_profile_private
  after insert or update of phone, address, latitude, longitude, is_admin, onboarding_completed,
    equipment, availability_prompted_at, allow_recommendations
  on public.profiles
  for each row execute function public.sync_profile_private();

create policy "Public profile rows are readable" on public.profiles
  for select to anon, authenticated
  using (true);

-- Table-level SELECT still exposes every column, so replace it with the
-- public column list. Private fields stay writable and are read from
-- profile_private by the owner.
revoke select on table public.profiles from anon, authenticated;
grant select (
  id, full_name, display_name, avatar_url, bio, skills, qualifications, region,
  primary_role, role, created_at, availability_status, availability_until,
  availability_updated_at, business_name
) on public.profiles to anon, authenticated;

-- ── Removed questions stay visible as redacted stubs ─────────────────────
update public.job_questions
   set question = '',
       answer = null,
       asker_id = null,
       answered_by = null,
       answered_at = null,
       edited_at = null
 where removed_at is not null;

create or replace function public.remove_job_question(p_question_id uuid)
returns public.job_questions
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.job_questions;
begin
  perform public.refuse_assistant_token();
  if auth.uid() is null then
    raise exception 'Sign in to remove your question' using errcode = '42501';
  end if;

  select * into v_row from public.job_questions where id = p_question_id for update;
  if not found or v_row.asker_id is distinct from auth.uid() then
    raise exception 'Only the person who asked can remove this question.' using errcode = '42501';
  end if;
  if v_row.removed_at is not null then
    return v_row;
  end if;

  insert into public.question_edits (question_id, old_body, kind) values (v_row.id, v_row.question, 'remove');

  perform set_config('app.job_question_author_change', 'on', true);
  update public.job_questions
     set removed_at = now(),
         question = '',
         answer = null,
         asker_id = null,
         answered_by = null,
         answered_at = null,
         edited_at = null
   where id = v_row.id
   returning * into v_row;
  perform set_config('app.job_question_author_change', 'off', true);
  return v_row;
end;
$$;
revoke all on function public.remove_job_question(uuid) from public, anon;
grant execute on function public.remove_job_question(uuid) to authenticated;

drop policy if exists "Anyone can view questions that aren't removed" on public.job_questions;
create policy "Anyone can view questions" on public.job_questions
  for select using (true);

-- ── Public views run as the caller ──────────────────────────────────────
create or replace view public.jobs_public
  with (security_invoker = true, security_barrier = true) as
select j.id, j.requester_id, j.title, j.description, j.category, j.price_type, j.price, j.status, j.visibility,
 j.hide_exact_location, j.location_area, j.schedule_type, j.scheduled_date, j.date_from, j.date_to,
 j.materials_type, j.access_conditions, j.photos, j.area_hectares, j.cancellation_reason, j.cancellation_note, j.created_at,
 case when public.can_see_job_location(j.id) then p.location_name
      when not j.hide_exact_location then coalesce(nullif(btrim(j.location_area), ''), public.locality_from_address(p.location_name), j.location_name) end as location_name,
 case when public.can_see_job_location(j.id) then p.latitude
      when not j.hide_exact_location then round(coalesce(p.latitude, j.latitude), 2) end as latitude,
 case when public.can_see_job_location(j.id) then p.longitude
      when not j.hide_exact_location then round(coalesce(p.longitude, j.longitude), 2) end as longitude,
 case when public.can_see_job_location(j.id) then p.location_note end as location_note,
 case when public.can_see_job_location(j.id) then p.area_polygon end as area_polygon,
 public.can_see_job_location(j.id) as location_exact,
 j.open_to_recommendations
from public.jobs j
left join public.job_private_locations p on p.job_id = j.id
where public.can_view_listed_job(j.id);

create or replace view public.profiles_public
  with (security_invoker = true) as
  select
    id, full_name, display_name, avatar_url, bio, skills, qualifications, region,
    primary_role, role, created_at, availability_status, availability_until,
    availability_updated_at, business_name
  from public.profiles;

create or replace view public.services_public
  with (security_invoker = true, security_barrier = true) as
select id, provider_id, title, description, category, pricing_type, unit_label, rate, minimum_units,
 travel_range_km, availability, payment_timing, includes_equipment, is_active, photos, location_name,
 null::numeric as latitude, null::numeric as longitude, created_at,
 null::numeric as service_latitude, null::numeric as service_longitude, materials,
 card_headline, card_supporting_text, card_style, pricing_add_ons, pricing_terms, min_charge,
 pricing_variants, kind, direction, close_reason, closed_at, max_units,
 service_latitude::double precision as discovery_latitude,
 service_longitude::double precision as discovery_longitude,
 true as discovery_location_approximate,
 case when availability_enabled then availability_status else 'accepting_bookings' end as availability_status,
 case when availability_enabled then lead_time_type else 'not_specified' end as lead_time_type,
 case when availability_enabled then lead_time_min_days end as lead_time_min_days,
 case when availability_enabled then lead_time_max_days end as lead_time_max_days,
 case when availability_enabled then lead_time_date end as lead_time_date,
 case when availability_enabled then availability_message end as availability_message,
 case when availability_enabled then availability_updated_at end as availability_updated_at,
 availability_enabled, website_url, payment_methods, working_hours, available_until, service_towns
from public.services s
where (is_active and closed_at is null) or provider_id = auth.uid() or public.can_read_listing_context(id);
create or replace view public.job_questions_public
  with (security_invoker = true) as
  select
    q.id, q.job_id,
    case when q.removed_at is null then q.asker_id end as asker_id,
    case when q.removed_at is null then q.question end as question,
    case when q.removed_at is null then q.answer end as answer,
    case when q.removed_at is null then q.answered_by end as answered_by,
    case when q.removed_at is null then q.answered_at end as answered_at,
    q.created_at,
    case when q.removed_at is null then q.edited_at end as edited_at,
    q.removed_at, q.parent_id
  from public.job_questions q;
create or replace view public.connections
  with (security_invoker = true) as
  with engagements as (
    select j.requester_id, b.provider_id, 'job'::text as kind, j.category, j.created_at as engaged_at
      from public.jobs j
      join public.bids b on b.job_id = j.id and b.status = 'accepted'
     where j.status = 'completed' and j.requester_id is not null and b.provider_id is not null
    union all
    select bk.requester_id, bk.provider_id, 'booking'::text as kind, s.category, bk.created_at as engaged_at
      from public.bookings bk
      left join public.services s on s.id = bk.service_id
     where bk.status = 'completed' and bk.requester_id is not null and bk.provider_id is not null
  )
  select e.requester_id, e.provider_id,
    count(*)::int as times_worked,
    count(*) filter (where e.kind = 'job')::int as jobs_count,
    count(*) filter (where e.kind = 'booking')::int as bookings_count,
    max(e.engaged_at) as last_engaged_at,
    min(e.engaged_at) as first_engaged_at,
    array_remove(array_agg(distinct e.category), null) as categories
  from engagements e
  where auth.uid() in (e.requester_id, e.provider_id)
  group by e.requester_id, e.provider_id;
commit;
