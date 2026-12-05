-- Tester feedback (item 16): referral notices named people by first word only
-- ("Fix" for a business), without the recommender's reason. Signed-in notices
-- now use the full display name (business or person) and quote the note.
-- The public share-link preview keeps first names (referral_invite_preview).

begin;

create or replace function public.referral_member_name(p_user uuid)
returns text language sql stable set search_path = public as $$
  select coalesce(nullif(btrim(coalesce(nullif(btrim(p.display_name), ''), p.full_name)), ''), 'Someone')
    from public.profiles p where p.id = p_user;
$$;
revoke all on function public.referral_member_name(uuid) from public, anon, authenticated;

create or replace function public.notify_referral()
returns trigger language plpgsql security definer set search_path = public as $$
declare j public.jobs%rowtype; v_referrer text; v_referred text; v_area text;
  v_note text := coalesce(': "' || nullif(btrim(coalesce(NEW.note, '')), '') || '"', '');
begin
  if NEW.job_id is null or NEW.referred_user_id is null then return NEW; end if;
  if TG_OP = 'UPDATE' and OLD.referred_user_id is not null then return NEW; end if;
  select * into j from public.jobs where id = NEW.job_id;
  v_referrer := public.referral_member_name(NEW.referrer_id);
  v_referred := public.referral_member_name(NEW.referred_user_id);
  v_area := public.referral_job_area(j);
  insert into public.notifications (user_id, type, title, body, metadata)
  values (NEW.referred_user_id, 'referral_received', 'You''ve been recommended',
          v_referrer || ' recommended you for ' || coalesce(j.title, 'a job') || ' near ' || v_area || v_note,
          jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referrer_id));
  if TG_OP = 'INSERT' then
    -- A member recommended directly: tell the job owner.
    if j.requester_id is not null and j.requester_id <> NEW.referrer_id then
      insert into public.notifications (user_id, type, title, body, metadata)
      values (j.requester_id, 'referral_suggested', 'New recommendation',
              v_referrer || ' recommended ' || v_referred || ' for ' || coalesce(j.title, 'your job') || v_note,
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
          public.referral_member_name(NEW.referred_user_id) || ' got the ' || coalesce(v_title, 'job') || ' job — thanks for the recommendation.',
          jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referred_user_id));
  return NEW;
end $$;
revoke all on function public.notify_referral_hired() from public, anon, authenticated;

commit;
