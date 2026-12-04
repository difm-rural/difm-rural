-- Referrals: tell the job owner when a member is recommended for their job.
--
-- Until now the owner only heard about a recommendation when someone claimed a
-- share link (referral_joined). A member recommended directly reached the
-- recommended person but not the owner, who had nothing pointing them at the
-- "Recommended" section. Now a referral inserted with referred_user_id set also
-- notifies the owner (type referral_suggested):
--   "<referrer first name> recommended <referred first name> for <job title>"
-- Share links (referred_user_id null) send nothing until claimed; claiming still
-- sends referral_joined as before. Otherwise the same as
-- 20261204120000_referrals.sql.
create or replace function public.notify_referral()
returns trigger language plpgsql security definer set search_path = public as $$
declare j public.jobs%rowtype; v_referrer text; v_referred text; v_area text;
begin
  if NEW.job_id is null or NEW.referred_user_id is null then return NEW; end if;
  if TG_OP = 'UPDATE' and OLD.referred_user_id is not null then return NEW; end if;
  select * into j from public.jobs where id = NEW.job_id;
  v_referrer := public.referral_first_name(NEW.referrer_id);
  v_referred := public.referral_first_name(NEW.referred_user_id);
  v_area := public.referral_job_area(j);
  insert into public.notifications (user_id, type, title, body, metadata)
  values (NEW.referred_user_id, 'referral_received', 'You''ve been recommended',
          v_referrer || ' recommended you for ' || coalesce(j.title, 'a job') || ' near ' || v_area,
          jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referrer_id));
  if TG_OP = 'INSERT' then
    -- A member recommended directly: tell the job owner.
    if j.requester_id is not null and j.requester_id <> NEW.referrer_id then
      insert into public.notifications (user_id, type, title, body, metadata)
      values (j.requester_id, 'referral_suggested', 'New recommendation',
              v_referrer || ' recommended ' || v_referred || ' for ' || coalesce(j.title, 'your job'),
              jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referrer_id));
    end if;
  else
    -- A share link was claimed: tell the job owner and the person who shared it.
    insert into public.notifications (user_id, type, title, body, metadata)
    values (j.requester_id, 'referral_joined', 'New recommendation',
            v_referrer || ' recommended ' || v_referred || ' for ' || coalesce(j.title, 'your job'),
            jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referred_user_id)),
           (NEW.referrer_id, 'referral_joined', 'Your link was used',
            v_referred || ' joined from your recommendation for ' || coalesce(j.title, 'a job'),
            jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referred_user_id));
  end if;
  return NEW;
end $$;
revoke all on function public.notify_referral() from public, anon, authenticated;
