-- Referrals Phase 1: RPC rules and RLS. Disposable, empty local PostgreSQL only
-- (creates fixture tables and roles, then rolls back):
--   psql -X -v ON_ERROR_STOP=1 -f tests/referrals.sql
begin;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;

create table public.profiles(id uuid primary key, full_name text, display_name text, avatar_url text, region text);
create table public.jobs(id uuid primary key, requester_id uuid, status text, visibility text default 'public',
  title text, location_area text, location_name text,
  -- the rest of what the jobs_public view reads (Phase 2 rebuilds it)
  description text, category text, price_type text, price numeric, hide_exact_location boolean default false,
  schedule_type text, scheduled_date date, date_from date, date_to date, materials_type text, access_conditions text[],
  photos text[], area_hectares numeric, cancellation_reason text, cancellation_note text, created_at timestamptz default now(),
  latitude double precision, longitude double precision, location_note text, area_polygon jsonb);
create function public.can_view_job(p uuid) returns boolean language sql stable as $$ select true $$;
create function public.can_see_job_location(p uuid) returns boolean language sql stable as $$ select false $$;
create table public.services(id uuid primary key);
create table public.bids(id uuid primary key default gen_random_uuid(), job_id uuid, provider_id uuid, status text default 'pending');
create table public.notifications(id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text, body text, metadata jsonb);
create function public.locality_from_address(addr text) returns text language sql immutable as $$ select null::text $$;
grant select on public.jobs, public.notifications to authenticated; -- fixture: lets the checks read them

\ir ../supabase/migrations/20261204120000_referrals.sql
\ir ../supabase/migrations/20261205090000_referrals_phase2.sql
\ir ../supabase/migrations/20261207090000_referral_owner_notice.sql

-- Owner Olive, referrer Rita, members Sam, Tom, Una, Vic, Wes, Xia; Opted-out Ollie; Stranger Stan.
insert into public.profiles(id, full_name) values
 ('00000000-0000-0000-0000-00000000000a','Olive Owner'),('00000000-0000-0000-0000-00000000000b','Rita Moana'),
 ('00000000-0000-0000-0000-00000000000c','Sam Smith'),('00000000-0000-0000-0000-00000000000d','Tom Tui'),
 ('00000000-0000-0000-0000-00000000000e','Una U'),('00000000-0000-0000-0000-00000000000f','Vic V'),
 ('00000000-0000-0000-0000-000000000010','Wes W'),('00000000-0000-0000-0000-000000000011','Xia X'),
 ('00000000-0000-0000-0000-000000000012','Ollie Optout'),('00000000-0000-0000-0000-000000000013','Stan Stranger');
update public.profiles set allow_recommendations = false where id = '00000000-0000-0000-0000-000000000012';
insert into public.jobs values
 ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000a','open','public','Boundary fence','Waitoki','12 Secret Road, Waitoki'),
 ('10000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-00000000000a','accepted','public','Done job','Waitoki','12 Secret Road'),
 ('10000000-0000-0000-0000-000000000003','00000000-0000-0000-0000-00000000000a','open','invite_only','Private job','Waitoki','12 Secret Road');

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('test.uid', coalesce(p::text, ''), true); end $$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm not like '%' || p_message || '%' then raise exception 'Expected "%", got "%"', p_message, sqlerrm; end if;
    return;
  end;
  raise exception 'Expected error "%" but it succeeded: %', p_message, p_sql;
end $$;

set role authenticated;
do $$
declare
  job constant uuid := '10000000-0000-0000-0000-000000000001';
  olive constant uuid := '00000000-0000-0000-0000-00000000000a';
  rita constant uuid := '00000000-0000-0000-0000-00000000000b';
  sam constant uuid := '00000000-0000-0000-0000-00000000000c';
  stan constant uuid := '00000000-0000-0000-0000-000000000013';
  invite jsonb; ref uuid; n integer;
begin
  perform pg_temp.as_user(rita);
  -- Self-referral, owner referral, opted-out user, closed and private jobs.
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, rita), 'recommend yourself');
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, olive), 'posted this job');
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, '00000000-0000-0000-0000-000000000012'), 'isn''t taking recommendations');
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', '10000000-0000-0000-0000-000000000002', sam), 'no longer open');
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', '10000000-0000-0000-0000-000000000003', sam), 'no longer open');
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L,%L)', job, sam, repeat('x', 141)), '140 characters');

  -- The owner can't recommend on their own job.
  perform pg_temp.as_user(olive);
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, sam), 'your own job');
  perform pg_temp.expect_error(format('select public.create_referral_invite(%L)', job), 'your own job');

  -- A recommendation notifies the referred person with the general area only.
  perform pg_temp.as_user(rita);
  ref := public.create_referral(job, sam, 'Did our boundary fence, really tidy');
  if (select count(*) from public.notifications where user_id = sam and type = 'referral_received'
       and body = 'Rita recommended you for Boundary fence near Waitoki') <> 1 then
    raise exception 'Referred notification missing or wrong';
  end if;
  if exists (select 1 from public.notifications where body like '%Secret Road%') then raise exception 'Exact address leaked'; end if;
  -- ...and tells the job owner, exactly once.
  if (select count(*) from public.notifications where user_id = olive and type = 'referral_suggested'
       and body = 'Rita recommended Sam for Boundary fence' and metadata->>'job_id' = job::text) <> 1
     or (select count(*) from public.notifications where user_id = olive) <> 1 then
    raise exception 'A member referral should send the owner exactly one notification';
  end if;

  -- Duplicate blocked.
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, sam), 'already recommended');

  -- Up to 5 per job (Sam + 3 more + 1 invite), the 6th blocked.
  perform public.create_referral(job, '00000000-0000-0000-0000-00000000000d');
  perform public.create_referral(job, '00000000-0000-0000-0000-00000000000e');
  perform public.create_referral(job, '00000000-0000-0000-0000-00000000000f');
  invite := public.create_referral_invite(job, 'You''d be great');
  if invite->>'area' <> 'Waitoki' or invite->>'job_title' <> 'Boundary fence' or length(invite->>'token') < 32 then
    raise exception 'Invite payload wrong: %', invite;
  end if;
  perform pg_temp.expect_error(format('select public.create_referral(%L,%L)', job, '00000000-0000-0000-0000-000000000010'), '5 recommendations');
  -- Four member referrals, four owner notices; the unclaimed share link sends nothing.
  if (select count(*) from public.notifications where user_id = olive) <> 4
     or (select count(*) from public.notifications where user_id = olive and type = 'referral_suggested') <> 4 then
    raise exception 'Unclaimed invite should not notify the owner';
  end if;
  perform pg_temp.expect_error(format('select public.create_referral_invite(%L)', job), '5 recommendations');

  -- The referrer can't claim their own link; the owner can't either.
  perform pg_temp.expect_error(format('select public.claim_referral_invite(%L)', invite->>'token'), 'your own recommendation link');
  perform pg_temp.as_user(olive);
  perform pg_temp.expect_error(format('select public.claim_referral_invite(%L)', invite->>'token'), 'your own job');
  if public.pending_referral_invites(job) <> 1 then raise exception 'Owner should see 1 pending invite'; end if;

  -- Claim works once, notifies the owner and the referrer.
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000011');
  if public.claim_referral_invite(invite->>'token') <> job then raise exception 'Claim should return the job'; end if;
  if public.claim_referral_invite(invite->>'token') <> job then raise exception 'Re-claim by the same person should just open the job'; end if;
  perform pg_temp.as_user(stan);
  perform pg_temp.expect_error(format('select public.claim_referral_invite(%L)', invite->>'token'), 'already been used');
  if (select count(*) from public.notifications where type = 'referral_joined' and user_id in (olive, rita)) <> 2 then
    raise exception 'Claim should notify the owner and the referrer';
  end if;
  if (select count(*) from public.notifications where user_id = olive and type = 'referral_suggested') <> 4 then
    raise exception 'Claiming a link should not also send referral_suggested';
  end if;
  if (select count(*) from public.notifications where type = 'referral_received' and user_id = '00000000-0000-0000-0000-000000000011') <> 1 then
    raise exception 'Claimer should get the recommendation notification';
  end if;

  -- RLS: an unrelated member sees nothing; the owner sees all 5; Sam sees only his.
  perform pg_temp.as_user(stan);
  if (select count(*) from public.referrals) <> 0 then raise exception 'Unrelated member can see referrals'; end if;
  perform pg_temp.as_user(olive);
  if (select count(*) from public.referrals where job_id = job) <> 5 then raise exception 'Owner should see 5 referrals'; end if;
  perform pg_temp.as_user(sam);
  if (select count(*) from public.referrals) <> 1 then raise exception 'Referred person should see only theirs'; end if;

  -- Status: the referred person sets viewed/responded/dismissed; others can't; viewed never goes backwards.
  perform public.update_referral_status(ref, 'viewed');
  perform public.update_referral_status(ref, 'responded');
  perform public.update_referral_status(ref, 'viewed');
  if (select status from public.referrals where id = ref) <> 'responded' then raise exception 'Viewed must not undo responded'; end if;
  perform pg_temp.expect_error(format('select public.update_referral_status(%L,%L)', ref, 'hired'), 'can''t change');
  perform pg_temp.as_user(stan);
  perform pg_temp.expect_error(format('select public.update_referral_status(%L,%L)', ref, 'dismissed'), 'can''t change');

  -- Search leaves out you, the owner and opted-out members.
  perform pg_temp.as_user(rita);
  select count(*) into n from public.search_recommendable_members(job, 'o')
   where id in (rita, olive, '00000000-0000-0000-0000-000000000012');
  if n <> 0 then raise exception 'Search too short should return nothing'; end if;
  select count(*) into n from public.search_recommendable_members(job, 'Ol') where true;
  if n <> 0 then raise exception 'Search must leave out the owner and opted-out members'; end if;
  if (select count(*) from public.search_recommendable_members(job, 'Sam')) <> 1 then raise exception 'Search should find Sam'; end if;

  -- Public link page preview: title and area, not the address.
  if (select area from public.referral_invite_preview(invite->>'token')) <> 'Waitoki' then raise exception 'Preview wrong'; end if;
end $$;

-- Clients can't write directly, and can't read the token column.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000b');
  begin
    insert into public.referrals(job_id, referrer_id, referred_user_id) values
      ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-000000000010');
    raise exception 'Direct insert allowed';
  exception when insufficient_privilege then null; end;
  begin
    perform invite_token from public.referrals;
    raise exception 'Token readable';
  exception when insufficient_privilege then null; end;
end $$;

-- Accepting an offer marks the recommendation hired.
reset role;
insert into public.bids(job_id, provider_id) values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000c');
update public.bids set status = 'accepted' where provider_id = '00000000-0000-0000-0000-00000000000c';
do $$ begin
  if (select status from public.referrals where referred_user_id = '00000000-0000-0000-0000-00000000000c') <> 'hired' then
    raise exception 'Accepted offer should mark the referral hired';
  end if;
end $$;

-- ── Phase 2 ──────────────────────────────────────────────────────────────
-- (a) "Open to recommendations" is enforced by the database: public jobs only.
do $$ begin
  update public.jobs set open_to_recommendations = true where id = '10000000-0000-0000-0000-000000000001';
  begin
    update public.jobs set open_to_recommendations = true where id = '10000000-0000-0000-0000-000000000003';
    raise exception 'Flag allowed on an invite-only job';
  exception when check_violation then null; end;
  if not (select open_to_recommendations from public.jobs_public where id = '10000000-0000-0000-0000-000000000001') then
    raise exception 'jobs_public should expose the flag';
  end if;
end $$;

-- (b) A change to hired thanks the referrer exactly once.
do $$
declare rita constant uuid := '00000000-0000-0000-0000-00000000000b';
begin
  -- Sam was hired above (accepted offer): one thank-you to Rita.
  if (select count(*) from public.notifications where user_id = rita and type = 'referral_hired'
        and body = 'Sam got the Boundary fence job — thanks for the recommendation.') <> 1 then
    raise exception 'Expected exactly one thank-you for Sam';
  end if;
  -- Saving hired again, or other status changes, send nothing more.
  update public.referrals set status = 'hired' where referred_user_id = '00000000-0000-0000-0000-00000000000c';
  update public.referrals set status = 'viewed' where referred_user_id = '00000000-0000-0000-0000-00000000000d';
  if (select count(*) from public.notifications where type = 'referral_hired') <> 1 then
    raise exception 'Only the change to hired should notify';
  end if;
  -- Tom hired by the owner through the RPC: a second, separate thank-you.
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000a');
  perform public.update_referral_status((select id from public.referrals where referred_user_id = '00000000-0000-0000-0000-00000000000d'), 'hired');
  if (select count(*) from public.notifications where user_id = rita and type = 'referral_hired') <> 2 then
    raise exception 'Tom being hired should thank Rita once';
  end if;
end $$;

-- (c, d) Counts: two numbers for anyone, never rows; dismissed excluded.
do $$ begin
  perform pg_temp.as_user('00000000-0000-0000-0000-00000000000e');  -- Una dismisses hers
  perform public.update_referral_status((select id from public.referrals where referred_user_id = '00000000-0000-0000-0000-00000000000e'), 'dismissed');
end $$;
set role authenticated;
do $$
declare c record; n integer;
begin
  perform pg_temp.as_user('00000000-0000-0000-0000-000000000013');  -- Stan: can't read any referral rows
  if (select count(*) from public.referrals) <> 0 then raise exception 'Stan should see no referral rows'; end if;
  select count(*) into n from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000b');
  if n <> 1 then raise exception 'Counts should be a single row of numbers'; end if;
  select * into c from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000b');
  if c.recommended_by <> 0 or c.recommendations_hired <> 2 then raise exception 'Rita counts wrong: %', c; end if;
  select * into c from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000c');
  if c.recommended_by <> 1 or c.recommendations_hired <> 0 then raise exception 'Sam counts wrong: %', c; end if;
  select * into c from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000e');
  if c.recommended_by <> 0 then raise exception 'Dismissed recommendation must not count: %', c; end if;
  select * into c from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000f');
  if c.recommended_by <> 1 then raise exception 'Vic (suggested) should count: %', c; end if;
end $$;
set role anon;
do $$ begin
  if (select recommendations_hired from public.get_recommendation_counts('00000000-0000-0000-0000-00000000000b')) <> 2 then
    raise exception 'Guests should see the same counts';
  end if;
end $$;
reset role;

-- No push could be sent: this database has no notifications webhook or pg_net.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_net') then raise exception 'pg_net present: pushes possible'; end if;
end $$;

select 'referrals.sql: all checks passed' as result;
rollback;
