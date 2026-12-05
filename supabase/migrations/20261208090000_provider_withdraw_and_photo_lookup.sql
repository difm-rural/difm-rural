-- 1. The accepted provider can withdraw from a job (tester feedback: once an
--    offer was accepted the provider had no way back, only Mark complete).
--    The job reopens: their offer is removed, the confirmed arrival time is
--    cleared, the other offers go back to pending (they were only "rejected"
--    because another offer was accepted), and the requester is told why.
--    Those providers are told their offer is back under consideration.
-- 2. jobs_with_primary_photo: which of a page of jobs have a private primary
--    photo, so the website asks for /job-media only for those (it was asking
--    for every card and getting 404s).

-- Offer statuses may only be changed by the job owner. The one exception is
-- this function, for the one job it is reopening (a transaction-local setting
-- that clients cannot set: PostgREST exposes no set_config).
create or replace function public.protect_bid_integrity()
returns trigger language plpgsql set search_path to '' as $$
begin
 if new.job_id is distinct from old.job_id or new.provider_id is distinct from old.provider_id
 then raise exception 'An offer cannot change its job or provider'; end if;
 if new.status is distinct from old.status and auth.uid() is not null then
  if new.status='pending' and old.status='rejected'
     and current_setting('rc.reopening_job', true) = new.job_id::text then
   return new;
  end if;
  if public.job_owner_id(new.job_id) is distinct from auth.uid()
  then raise exception 'Only the job owner can change an offer status'; end if;
  if new.status='accepted' and (current_user in ('anon','authenticated') or old.status<>'pending' or not exists(
      select 1 from public.jobs j where j.id=new.job_id and j.status='accepted')
      or exists(select 1 from public.bids b where b.job_id=new.job_id and b.id<>new.id and b.status='accepted'))
  then raise exception 'Use the offer acceptance operation to accept a pending offer'; end if;
 end if;
 return new;
end $$;

create or replace function public.withdraw_from_accepted_job(p_job_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job public.jobs%rowtype;
  offer public.bids%rowtype;
  reason text := nullif(trim(coalesce(p_reason, '')), '');
  provider_name text;
  reopened record;
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if reason is null then raise exception 'Say why you are withdrawing.'; end if;
  if length(reason) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  select * into job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'This job is unavailable.'; end if;
  select * into offer from public.bids where job_id = job.id and status = 'accepted' for update;
  if not found or offer.provider_id is distinct from auth.uid() then raise exception 'Only the accepted provider can withdraw.'; end if;
  if job.status not in ('accepted', 'in_progress') then raise exception 'This job can no longer be withdrawn from.'; end if;

  perform set_config('rc.reopening_job', job.id::text, true);
  delete from public.bids where id = offer.id;
  delete from public.work_schedules where job_id = job.id;
  update public.jobs set status = 'open', accepted_at = null where id = job.id;

  select nullif(split_part(trim(coalesce(full_name, '')), ' ', 1), '') into provider_name
    from public.profiles where id = offer.provider_id;
  insert into public.notifications(user_id, type, body, metadata)
  values (job.requester_id, 'job_reopened',
    format('%s withdrew from "%s": %s. The job is open for offers again.', coalesce(provider_name, 'The provider'), coalesce(job.title, 'your job'), rtrim(reason, '.')),
    jsonb_build_object('job_id', job.id, 'reason', reason, 'withdrawn_by', offer.provider_id));

  for reopened in
    update public.bids set status = 'pending' where job_id = job.id and status = 'rejected' returning provider_id
  loop
    insert into public.notifications(user_id, type, body, metadata)
    values (reopened.provider_id, 'job_reopened',
      format('"%s" is open again. Your offer is back under consideration.', coalesce(job.title, 'A job')),
      jsonb_build_object('job_id', job.id));
  end loop;
  perform set_config('rc.reopening_job', '', true);
end;
$$;
revoke all on function public.withdraw_from_accepted_job(uuid, text) from public, anon;
grant execute on function public.withdraw_from_accepted_job(uuid, text) to authenticated;

create or replace function public.jobs_with_primary_photo(p_jobs uuid[])
returns setof uuid language sql stable security definer set search_path = '' as $$
  select distinct m.job_id from public.job_primary_media m join public.jobs j on j.id = m.job_id
  where m.job_id = any(p_jobs[1:200]) and j.requester_id = m.requester_id
    and m.state = 'published' and m.slot = 0
    and public.job_media_visible(m.job_id, auth.uid());
$$;
revoke all on function public.jobs_with_primary_photo(uuid[]) from public, anon;
grant execute on function public.jobs_with_primary_photo(uuid[]) to authenticated;
