-- Keep the provider's last withdrawal independent of the live bid, which must
-- still disappear to release the job and revoke access to the exact address.
create table public.job_withdrawals (
  job_id uuid references public.jobs(id) on delete cascade,
  provider_id uuid references auth.users(id) on delete cascade,
  reason text not null,
  withdrawn_at timestamptz not null default now(),
  primary key (provider_id, job_id)
);
alter table public.job_withdrawals enable row level security;
revoke all on public.job_withdrawals from public, anon, authenticated;
grant select on public.job_withdrawals to authenticated;
create policy own_withdrawals on public.job_withdrawals for select to authenticated
  using (provider_id = auth.uid());
create policy no_assistants on public.job_withdrawals as restrictive for all
  using (not public.is_assistant_token()) with check (not public.is_assistant_token());

create or replace function public.withdraw_from_accepted_job(p_job_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job public.jobs;
  offer public.bids;
  reason text;
  provider_name text;
  reopened record;
begin
  perform public.refuse_assistant_token();
  reason := nullif(trim(coalesce(p_reason, '')), '');
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if reason is null then raise exception 'Say why you are withdrawing.'; end if;
  if length(reason) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  select * into job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'This job is unavailable.'; end if;
  select * into offer from public.bids where job_id = job.id and status = 'accepted' for update;
  if not found or offer.provider_id is distinct from auth.uid() then raise exception 'Only the accepted provider can withdraw.'; end if;
  if job.status not in ('accepted', 'in_progress') then raise exception 'This job can no longer be withdrawn from.'; end if;

  insert into public.job_withdrawals (job_id, provider_id, reason)
  values (job.id, offer.provider_id, reason)
  on conflict (provider_id, job_id) do update
    set reason = excluded.reason, withdrawn_at = excluded.withdrawn_at;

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
