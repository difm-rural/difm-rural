-- Job view counts: count any signed-in member who opens someone else's open,
-- public job, not just accounts whose profile role is provider/both.
--
-- Why: everyone can now offer on jobs (src/lib/roles.js canProvide() is
-- always true), but profiles.primary_role still defaults to 'requester' and
-- 8 of 19 members had it. Those members could open a job and make an offer
-- without ever counting as a view. Otherwise identical to the live
-- record_job_provider_view (20261118200000_assistant_tokens_read_only.sql).
--
-- What a job "view" means: a signed-in member other than the requester opened
-- the job's detail while it was open and public; once per member per job.
create or replace function public.record_job_provider_view(p_job_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  perform public.refuse_assistant_token();
  if v_user_id is null then
    return false;
  end if;

  if not exists (
    select 1
      from public.jobs j
     where j.id = p_job_id
       and j.requester_id <> v_user_id
       and j.status = 'open'
       and coalesce(j.visibility, 'public') = 'public'
  ) then
    return false;
  end if;

  insert into public.job_provider_views (job_id, provider_id)
  values (p_job_id, v_user_id)
  on conflict (job_id, provider_id) do update
    set last_viewed_at = now(),
        open_count = public.job_provider_views.open_count + 1;

  return true;
end;
$$;
