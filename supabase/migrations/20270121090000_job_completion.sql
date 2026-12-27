-- Keep the original offer and public job description unchanged.
create table public.job_completions (
  job_id uuid primary key references public.jobs(id) on delete cascade,
  requester_id uuid not null,
  provider_id uuid not null,
  note text check (length(note) <= 1000),
  final_total numeric check (final_total between 0 and 99999999.99 and final_total = round(final_total,2)),
  created_at timestamptz not null default now()
);
alter table public.job_completions enable row level security;
revoke all on public.job_completions from public, anon, authenticated;
grant select on public.job_completions to authenticated;
create policy participants on public.job_completions for select to authenticated
  using (auth.uid() in (requester_id,provider_id));
create policy no_assistants on public.job_completions as restrictive for all
  using (not public.is_assistant_token()) with check (not public.is_assistant_token());

create function public.finish_job(p_job uuid, p_note text, p_total numeric, p_agreed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
begin
  perform public.refuse_assistant_token();
  if p_total is not null and p_agreed is not true then
    raise exception 'Confirm the final total was agreed with the customer.';
  end if;
  select requester_id into owner_id from public.jobs
    where id=p_job and status='accepted' for update;
  if not found or not exists (
    select from public.bids where job_id=p_job and status='accepted' and provider_id=auth.uid()
  ) or not exists (
    select from public.work_schedules where job_id=p_job and arrival_start_at is not null
  ) then
    raise exception 'Only the booked provider can complete a confirmed job.';
  end if;
  insert into public.job_completions(job_id,requester_id,provider_id,note,final_total)
    values (p_job,owner_id,auth.uid(),nullif(trim(p_note),''),p_total);
  update public.jobs set status='completed' where id=p_job;
end $$;
revoke all on function public.finish_job(uuid,text,numeric,boolean) from public, anon;
grant execute on function public.finish_job(uuid,text,numeric,boolean) to authenticated;

-- Reuse only the current provider's own linked bank instructions. Do not scan
-- ordinary chat or return the previous reference, recipient or message.
create function public.previous_job_bank_details()
returns table(account_name text, account_number text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  perform public.refuse_assistant_token();
  return query
    with instructions as (
      select b.payment_details_sent_at sent, m.content
      from public.bids b join public.messages m on m.id=b.payment_message_id and m.job_id=b.job_id
      where b.provider_id=auth.uid() and m.sender_id=auth.uid() and b.payment_method='bank_transfer'
      union all
      select b.payment_details_sent_at, m.content
      from public.bookings b join public.service_booking_messages m on m.id=b.payment_message_id and m.booking_id=b.id
      where b.provider_id=auth.uid() and m.sender_id=auth.uid() and b.payment_method='bank_transfer'
    )
    select nullif(trim(parts[1]),'—'), trim(parts[2])
    from instructions cross join lateral regexp_match(content,
      '(?:^|\n)(?:Please pay by bank transfer\.|Bank transfer)\n(?:Account name: ([^\n]+)\n)?Account number: ([^\n]+)') as parts
    where trim(parts[2]) not in ('','—')
    order by sent desc nulls last limit 1;
end $$;
revoke all on function public.previous_job_bank_details() from public, anon;
grant execute on function public.previous_job_bank_details() to authenticated;
