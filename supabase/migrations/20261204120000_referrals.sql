-- Referrals, Phase 1 ("Know someone?").
--
-- Any member viewing an open public job can recommend another member, or make
-- a share link for someone not yet on Rural Connections. The job owner sees the
-- recommendations on their job and can invite the person to quote.
--
-- * All writes go through the security-definer RPCs below; clients can only read.
-- * Notifications are made by triggers, as everywhere else in the app.
-- * Every message uses the job's general location only (location_area, else the
--   locality from the address), never the exact address or access details.
-- * Invite tokens are readable only by the member who made them (the job owner
--   sees a count, not the token), and no phone numbers or contacts are stored.

-- 1. Opt-out for being recommended.
alter table public.profiles
  add column if not exists allow_recommendations boolean not null default true;

-- 2. Referrals.
create table if not exists public.referrals (
  id               uuid primary key default gen_random_uuid(),
  job_id           uuid references public.jobs(id) on delete cascade,
  listing_id       uuid references public.services(id) on delete cascade,
  referrer_id      uuid not null references public.profiles(id) on delete cascade,
  referred_user_id uuid references public.profiles(id) on delete cascade,
  invite_token     text unique,
  note             text check (note is null or char_length(note) <= 140),
  status           text not null default 'suggested'
                   check (status in ('suggested', 'viewed', 'responded', 'hired', 'dismissed')),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint referrals_one_target check (num_nonnulls(job_id, listing_id) = 1),
  constraint referrals_person_or_invite check (referred_user_id is not null or invite_token is not null)
);
create unique index if not exists referrals_job_referrer_referred_key
  on public.referrals (job_id, referrer_id, referred_user_id) where referred_user_id is not null;
create index if not exists referrals_job_idx on public.referrals (job_id);
create index if not exists referrals_referred_user_idx on public.referrals (referred_user_id);
create index if not exists referrals_invite_token_idx on public.referrals (invite_token);

alter table public.referrals enable row level security;

drop policy if exists "Referrals visible to the people involved" on public.referrals;
create policy "Referrals visible to the people involved"
  on public.referrals for select to authenticated
  using (
    auth.uid() = referrer_id
    or auth.uid() = referred_user_id
    or exists (select 1 from public.jobs j where j.id = referrals.job_id and j.requester_id = auth.uid())
  );

-- Read-only for clients, and never the invite token (the RPC returns it once).
revoke all on public.referrals from anon, authenticated;
grant select (id, job_id, listing_id, referrer_id, referred_user_id, note, status, created_at, updated_at)
  on public.referrals to authenticated;

-- The job's general location, as shown publicly (same rule as recently_filled_jobs).
create or replace function public.referral_job_area(p_job public.jobs)
returns text language sql stable set search_path = public as $$
  select coalesce(nullif(btrim(p_job.location_area), ''), public.locality_from_address(p_job.location_name), 'your area');
$$;
revoke all on function public.referral_job_area(public.jobs) from public, anon, authenticated;

create or replace function public.referral_first_name(p_user uuid)
returns text language sql stable set search_path = public as $$
  select coalesce(nullif(split_part(btrim(coalesce(nullif(btrim(p.display_name), ''), p.full_name)), ' ', 1), ''), 'Someone')
    from public.profiles p where p.id = p_user;
$$;
revoke all on function public.referral_first_name(uuid) from public, anon, authenticated;

-- Shared checks: an open public job, not your own, under 5 referrals from you.
create or replace function public.referral_open_job(p_job_id uuid, p_referrer uuid)
returns public.jobs language plpgsql set search_path = public as $$
declare j public.jobs%rowtype;
begin
  if p_referrer is null then raise exception 'Sign in to recommend someone.'; end if;
  select * into j from public.jobs where id = p_job_id for update;
  if not found or j.status <> 'open' or j.visibility <> 'public' then
    raise exception 'This job is no longer open.';
  end if;
  if j.requester_id = p_referrer then raise exception 'You can''t recommend someone for your own job.'; end if;
  if (select count(*) from public.referrals where job_id = p_job_id and referrer_id = p_referrer) >= 5 then
    raise exception 'You''ve already made 5 recommendations for this job.';
  end if;
  return j;
end $$;
revoke all on function public.referral_open_job(uuid, uuid) from public, anon, authenticated;

-- 3. RPCs.
create or replace function public.create_referral(p_job_id uuid, p_referred_user_id uuid, p_note text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  j public.jobs%rowtype;
  v_id uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  j := public.referral_open_job(p_job_id, auth.uid());
  if p_referred_user_id is null or p_referred_user_id = auth.uid() then
    raise exception 'You can''t recommend yourself.';
  end if;
  if p_referred_user_id = j.requester_id then raise exception 'That person posted this job.'; end if;
  if not exists (select 1 from public.profiles where id = p_referred_user_id and allow_recommendations) then
    raise exception 'That person isn''t taking recommendations.';
  end if;
  if char_length(v_note) > 140 then raise exception 'Keep the note to 140 characters.'; end if;
  insert into public.referrals (job_id, referrer_id, referred_user_id, note)
  values (p_job_id, auth.uid(), p_referred_user_id, v_note)
  on conflict (job_id, referrer_id, referred_user_id) where referred_user_id is not null do nothing
  returning id into v_id;
  if v_id is null then raise exception 'You''ve already recommended them for this job.'; end if;
  return v_id;
end $$;
revoke all on function public.create_referral(uuid, uuid, text) from public, anon;
grant execute on function public.create_referral(uuid, uuid, text) to authenticated;

-- A share link for someone not on Rural Connections. Returns the token with the
-- job title and general location for the share text (never the address).
create or replace function public.create_referral_invite(p_job_id uuid, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  j public.jobs%rowtype;
  v_token text := replace(gen_random_uuid()::text, '-', '');  -- 122 random bits
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  j := public.referral_open_job(p_job_id, auth.uid());
  if char_length(v_note) > 140 then raise exception 'Keep the note to 140 characters.'; end if;
  insert into public.referrals (job_id, referrer_id, invite_token, note)
  values (p_job_id, auth.uid(), v_token, v_note);
  return jsonb_build_object('token', v_token, 'job_title', j.title, 'area', public.referral_job_area(j));
end $$;
revoke all on function public.create_referral_invite(uuid, text) from public, anon;
grant execute on function public.create_referral_invite(uuid, text) to authenticated;

-- Claim a share link once. Returns the job id to open.
create or replace function public.claim_referral_invite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare r public.referrals%rowtype; j public.jobs%rowtype;
begin
  if auth.uid() is null then raise exception 'Sign in to open this recommendation.'; end if;
  select * into r from public.referrals where invite_token = p_token for update;
  if not found then raise exception 'This link isn''t valid.'; end if;
  if r.referred_user_id = auth.uid() then return r.job_id; end if; -- already yours: just open the job
  if r.referred_user_id is not null then raise exception 'This link has already been used.'; end if;
  if r.referrer_id = auth.uid() then raise exception 'This is your own recommendation link.'; end if;
  select * into j from public.jobs where id = r.job_id;
  if j.requester_id = auth.uid() then raise exception 'This link is for your own job.'; end if;
  if exists (select 1 from public.referrals where job_id = r.job_id and referrer_id = r.referrer_id and referred_user_id = auth.uid()) then
    -- Already recommended by the same person: keep the existing one.
    delete from public.referrals where id = r.id;
    return r.job_id;
  end if;
  update public.referrals set referred_user_id = auth.uid(), updated_at = now() where id = r.id;
  return r.job_id;
end $$;
revoke all on function public.claim_referral_invite(text) from public, anon;
grant execute on function public.claim_referral_invite(text) to authenticated;

-- What a share link points to, for the public link page (no sign-in needed):
-- the job id, title and general location only, while the job is open.
create or replace function public.referral_invite_preview(p_token text)
returns table(job_id uuid, title text, area text, referrer_first_name text)
language sql stable security definer set search_path = public as $$
  select j.id, j.title, public.referral_job_area(j), public.referral_first_name(r.referrer_id)
    from public.referrals r join public.jobs j on j.id = r.job_id
   where r.invite_token = p_token and j.status = 'open' and j.visibility = 'public';
$$;
revoke all on function public.referral_invite_preview(text) from public;
grant execute on function public.referral_invite_preview(text) to anon, authenticated;

-- The referred person: viewed / responded / dismissed. The job owner: hired.
create or replace function public.update_referral_status(p_id uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.referrals%rowtype; v_owner uuid;
begin
  select * into r from public.referrals where id = p_id for update;
  if not found then raise exception 'Recommendation not found.'; end if;
  select requester_id into v_owner from public.jobs where id = r.job_id;
  if p_status in ('viewed', 'responded', 'dismissed') and r.referred_user_id = auth.uid() then
    -- Never move back: viewed doesn't undo responded or dismissed; hired is final.
    if r.status = 'hired' or (p_status = 'viewed' and r.status <> 'suggested') then return; end if;
  elsif p_status = 'hired' and v_owner = auth.uid() and r.referred_user_id is not null then
    null;
  else
    raise exception 'You can''t change this recommendation.';
  end if;
  update public.referrals set status = p_status, updated_at = now() where id = p_id;
end $$;
revoke all on function public.update_referral_status(uuid, text) from public, anon;
grant execute on function public.update_referral_status(uuid, text) to authenticated;

-- Members you can recommend: by name, at least 2 letters, up to 20. Leaves out
-- you, the job owner and anyone who has opted out.
create or replace function public.search_recommendable_members(p_job_id uuid, p_query text)
returns table(id uuid, full_name text, avatar_url text, region text)
language sql stable security definer set search_path = public as $$
  select p.id, coalesce(nullif(btrim(p.display_name), ''), p.full_name), p.avatar_url, p.region
    from public.profiles p
   where auth.uid() is not null
     and char_length(btrim(coalesce(p_query, ''))) >= 2
     and p.allow_recommendations
     and p.id <> auth.uid()
     and p.id is distinct from (select requester_id from public.jobs where id = p_job_id)
     and coalesce(nullif(btrim(p.display_name), ''), p.full_name) ilike
         '%' || replace(replace(replace(btrim(p_query), '\', '\\'), '%', '\%'), '_', '\_') || '%'
   order by coalesce(nullif(btrim(p.display_name), ''), p.full_name)
   limit 20;
$$;
revoke all on function public.search_recommendable_members(uuid, text) from public, anon;
grant execute on function public.search_recommendable_members(uuid, text) to authenticated;

-- Which of these people are taking recommendations (for the My People list).
create or replace function public.recommendable_member_ids(p_ids uuid[])
returns setof uuid language sql stable security definer set search_path = public as $$
  select id from public.profiles where auth.uid() is not null and id = any(p_ids) and allow_recommendations;
$$;
revoke all on function public.recommendable_member_ids(uuid[]) from public, anon;
grant execute on function public.recommendable_member_ids(uuid[]) to authenticated;

-- Unclaimed share links on a job, for the owner's "1 invite sent" line.
create or replace function public.pending_referral_invites(p_job_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.referrals r join public.jobs j on j.id = r.job_id
   where r.job_id = p_job_id and r.referred_user_id is null and j.requester_id = auth.uid();
$$;
revoke all on function public.pending_referral_invites(uuid) from public, anon;
grant execute on function public.pending_referral_invites(uuid) to authenticated;

-- 4. Notifications (trigger-made, like every other notification).
create or replace function public.notify_referral()
returns trigger language plpgsql security definer set search_path = public as $$
declare j public.jobs%rowtype; v_referrer text; v_referred text; v_area text;
begin
  if NEW.job_id is null or NEW.referred_user_id is null then return NEW; end if;
  if TG_OP = 'UPDATE' and OLD.referred_user_id is not null then return NEW; end if;
  select * into j from public.jobs where id = NEW.job_id;
  v_referrer := public.referral_first_name(NEW.referrer_id);
  v_area := public.referral_job_area(j);
  insert into public.notifications (user_id, type, title, body, metadata)
  values (NEW.referred_user_id, 'referral_received', 'You''ve been recommended',
          v_referrer || ' recommended you for ' || coalesce(j.title, 'a job') || ' near ' || v_area,
          jsonb_build_object('job_id', NEW.job_id, 'referral_id', NEW.id, 'sender_id', NEW.referrer_id));
  if TG_OP = 'UPDATE' then
    -- A share link was claimed: tell the job owner and the person who shared it.
    v_referred := public.referral_first_name(NEW.referred_user_id);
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

drop trigger if exists trg_notify_referral on public.referrals;
create trigger trg_notify_referral
  after insert or update of referred_user_id on public.referrals
  for each row execute function public.notify_referral();

-- 5. Hired: when an offer is accepted (app, web or assistant), mark any
--    recommendation of that provider on that job.
create or replace function public.mark_referral_hired()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if NEW.status = 'accepted' and OLD.status is distinct from 'accepted' then
    update public.referrals set status = 'hired', updated_at = now()
     where job_id = NEW.job_id and referred_user_id = NEW.provider_id and status <> 'hired';
  end if;
  return NEW;
end $$;
revoke all on function public.mark_referral_hired() from public, anon, authenticated;

drop trigger if exists trg_mark_referral_hired on public.bids;
create trigger trg_mark_referral_hired
  after update of status on public.bids
  for each row execute function public.mark_referral_hired();
