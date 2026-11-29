-- Daily push summary and job opportunity alerts ("Strong matches", by push)
-- are now on by default, for new and existing members. Seasonal reminder
-- emails stay opt-in (promotional email needs consent).
--
-- * New defaults: daily_digest true, opportunity_alert_mode 'instant'.
-- * Every member gets a preferences row. The senders (daily-digest, opportunity
--   alerts) only look at members with a row, and 10 of 19 had none; new
--   profiles now get one when they're created.
-- * Existing members: daily summary on; job alerts off -> Strong matches by
--   push. Members already on the daily job summary keep it.
-- * No burst: turning alerts on normally pushes every open job that already
--   matches. Matches that exist now are recorded as already notified, so
--   alerts start with jobs posted (or changed into a match) from here on.
begin;

alter table public.user_preferences
  alter column daily_digest set default true,
  alter column opportunity_alert_mode set default 'instant';

-- Do the switch without the per-row "refresh and deliver" trigger; matches are
-- rebuilt quietly below.
alter table public.user_preferences disable trigger preferences_refresh_opportunities;

insert into public.user_preferences (user_id)
select p.id from public.profiles p
 where not exists (select 1 from public.user_preferences u where u.user_id = p.id)
on conflict (user_id) do nothing;

update public.user_preferences
   set daily_digest = true
 where daily_digest is distinct from true;

update public.user_preferences
   set opportunity_alert_mode = 'instant',
       opportunity_push = true
 where opportunity_alert_mode = 'off';

alter table public.user_preferences enable trigger preferences_refresh_opportunities;

-- Current matches for everyone, marked as already notified (no burst).
insert into public.opportunity_matches (job_id, provider_id, score, distance_km, reasons, notified_at)
select c.job_id, c.provider_id, c.score, c.distance_km, c.reasons, now()
  from public.opportunity_candidates c
on conflict (job_id, provider_id) do update
   set score = excluded.score,
       distance_km = excluded.distance_km,
       reasons = excluded.reasons,
       notified_at = coalesce(public.opportunity_matches.notified_at, now()),
       updated_at = now();

-- New members get a preferences row (with the defaults above) straight away.
create or replace function public.create_default_user_preferences()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_preferences (user_id) values (new.id)
  on conflict (user_id) do nothing;
  return new;
exception when others then
  -- Never block a sign-up over preferences; the app upserts them later.
  raise warning 'Could not create preferences for %: %', new.id, sqlerrm;
  return new;
end;
$$;
revoke execute on function public.create_default_user_preferences() from public, anon, authenticated;

drop trigger if exists profiles_create_default_preferences on public.profiles;
create trigger profiles_create_default_preferences
  after insert on public.profiles
  for each row execute function public.create_default_user_preferences();

commit;
