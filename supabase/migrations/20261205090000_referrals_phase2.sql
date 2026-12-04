-- Referrals, Phase 2: "Open to recommendations" jobs, a thank-you to the
-- referrer when their recommendation is hired, and public recommendation counts.

-- 1. Posters can ask for recommendations. Public jobs only (the Phase 1 rule:
--    others can't see invite-only jobs, so they can't recommend anyone for them).
alter table public.jobs
  add column if not exists open_to_recommendations boolean not null default false;
alter table public.jobs drop constraint if exists jobs_recommendations_public_only;
alter table public.jobs add constraint jobs_recommendations_public_only
  check (not open_to_recommendations or visibility = 'public');

-- The public job view gains the flag (appended; everything else unchanged from
-- 20261121093421_job_location_locality_only.sql).
create or replace view public.jobs_public with (security_invoker=false,security_barrier=true) as
select j.id,j.requester_id,j.title,j.description,j.category,j.price_type,j.price,j.status,j.visibility,
 j.hide_exact_location,j.location_area,j.schedule_type,j.scheduled_date,j.date_from,j.date_to,
 j.materials_type,j.access_conditions,j.photos,j.area_hectares,j.cancellation_reason,j.cancellation_note,j.created_at,
 case when public.can_see_job_location(j.id) then j.location_name
      when not j.hide_exact_location then coalesce(nullif(btrim(j.location_area),''),public.locality_from_address(j.location_name)) end as location_name,
 case when public.can_see_job_location(j.id) then j.latitude
      when not j.hide_exact_location then round(j.latitude::numeric,2) end as latitude,
 case when public.can_see_job_location(j.id) then j.longitude
      when not j.hide_exact_location then round(j.longitude::numeric,2) end as longitude,
 case when public.can_see_job_location(j.id) then j.location_note end as location_note,
 case when public.can_see_job_location(j.id) then j.area_polygon end as area_polygon,
 public.can_see_job_location(j.id) as location_exact,
 j.open_to_recommendations
from public.jobs j where public.can_view_job(j.id);

revoke insert,update,delete,truncate,trigger,references on public.jobs_public from public,anon,authenticated;
grant select on public.jobs_public to anon,authenticated;

-- 2. Recommendation counts for a public profile. Two numbers only, never the
--    referral rows: runs as definer so every visitor sees the same counts,
--    while the rows themselves stay readable only by the people involved.
create or replace function public.get_recommendation_counts(p_profile_id uuid)
returns table(recommended_by integer, recommendations_hired integer)
language sql stable security definer set search_path = public as $$
  select
    (select count(distinct r.referrer_id)::integer from public.referrals r
      where r.referred_user_id = p_profile_id and r.status <> 'dismissed'),
    (select count(*)::integer from public.referrals r
      where r.referrer_id = p_profile_id and r.status = 'hired');
$$;
revoke all on function public.get_recommendation_counts(uuid) from public;
grant execute on function public.get_recommendation_counts(uuid) to anon, authenticated;

-- 3. Thank the referrer when their recommendation is hired (once, on the change
--    to 'hired'; nothing is sent when a job closes without them being hired).
create or replace function public.notify_referral_hired()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  if NEW.status <> 'hired' or OLD.status = 'hired' or NEW.referred_user_id is null or NEW.job_id is null then
    return NEW;
  end if;
  select title into v_title from public.jobs where id = NEW.job_id;
  insert into public.notifications (user_id, type, title, body, metadata)
  values (NEW.referrer_id, 'referral_hired', 'Your recommendation was hired',
          public.referral_first_name(NEW.referred_user_id) || ' got the ' || coalesce(v_title, 'job') || ' job — thanks for the recommendation.',
          jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referred_user_id));
  return NEW;
end $$;
revoke all on function public.notify_referral_hired() from public, anon, authenticated;

drop trigger if exists trg_notify_referral_hired on public.referrals;
create trigger trg_notify_referral_hired
  after update of status on public.referrals
  for each row execute function public.notify_referral_hired();
