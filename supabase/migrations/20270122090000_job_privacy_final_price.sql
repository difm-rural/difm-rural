-- Older App builds may still submit addresses. Keep only the four reporting
-- fields on job posts. This does not rewrite historical events or job records.
create function public.minimise_job_post_event() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 new.metadata := jsonb_strip_nulls(jsonb_build_object(
   'category',new.metadata->>'category',
   'price_type',new.metadata->>'price_type',
   'invited',new.metadata->'invited'='true'::jsonb,
   'repeated',new.metadata->'repeated'='true'::jsonb
 ));
 return new;
end $$;
revoke all on function public.minimise_job_post_event() from public,anon,authenticated;
create trigger minimise_job_post_event before insert or update on public.user_activity
 for each row when (new.event_type='job_posted') execute function public.minimise_job_post_event();

-- Historical job-post events may contain an address. An assistant session
-- must not inherit the member's or administrator's read access to them.
revoke truncate on public.user_activity from public, anon, authenticated;
create policy no_assistant_activity on public.user_activity as restrictive for all
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());

-- A recorded zero is a waived charge. NULL still means no amount was agreed.
-- Match the job completion range without relaxing invoice or payment limits.
alter table public.business_work
 drop constraint business_work_agreed_amount_check,
 add constraint business_work_agreed_amount_check check (agreed_amount between 0 and 99999999.99);

-- A queued invoice may be based on an offline copy from before completion.
-- Check its first issue against the current total. Do not rewrite or block
-- payment entries or revisions for invoices that have already been issued.
create function public.check_job_invoice_total() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 final_price numeric;
begin
 perform public.refuse_assistant_token();
 if new.documents->'invoice'->>'status'='Draft' then return new; end if;
 if tg_op='UPDATE' and old.invoice_amount is not null
    and old.documents->'invoice'->>'status' is distinct from 'Draft' then return new; end if;
 select c.final_total into final_price from public.job_completions c
  where c.job_id=new.source_job_id and c.provider_id=auth.uid();
 if final_price is not null and new.invoice_amount<>final_price then
  raise exception 'Review the final job total before issuing this invoice.' using errcode='P0802';
 end if;
 return new;
end $$;
revoke all on function public.check_job_invoice_total() from public,anon,authenticated;
create trigger check_job_invoice_total before insert or update on public.business_work
 for each row when (new.source_job_id is not null and new.invoice_amount is not null)
 execute function public.check_job_invoice_total();

-- Preserve the compact diary and all active assignments. Only completed jobs
-- get a final amount. Never treat rates or estimates as an agreed fixed price.
create or replace function public.business_diary(p_compact boolean default false) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 member_id uuid := auth.uid();
 result jsonb;
begin
 perform public.refuse_assistant_token();
 if member_id is null then raise exception 'Sign in first.'; end if;
 with assignments as (
  select 'job'::text kind,j.id,j.title,j.requester_id,j.scheduled_date::text requested,
   null::text delivery, s.arrival_start_at arrival,j.status,j.location_area::text work_area,case when b.pricing_type='fixed' then b.amount end agreed
  from public.bids b join public.jobs_public j on j.id=b.job_id
  left join public.work_schedules s on s.job_id=j.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status='accepted' and j.status in ('accepted','in_progress','awaiting_completion')
  union all
  select 'booking',b.id,coalesce(l.title,'Service booking'),b.requester_id,b.scheduled_date::text,
   b.delivery_date::text,s.arrival_start_at,b.status,null::text,null::numeric
  from public.bookings b left join public.services_public l on l.id=b.service_id
  left join public.work_schedules s on s.booking_id=b.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status in ('confirmed','in_progress','awaiting_completion','cancellation_requested')
 ), appointments as (
  select a.kind,a.id,a.title,a.requester_id,a.agreed,coalesce(p.full_name,'Customer') customer,a.status,a.work_area,
   coalesce(to_char(a.arrival at time zone 'Pacific/Auckland','YYYY-MM-DD'),a.delivery) as day,
   to_char(a.arrival at time zone 'Pacific/Auckland','HH24:MI') start_time,a.requested
  from assignments a left join public.profiles_public p on p.id=a.requester_id
 )
 select jsonb_build_object(
  'settings',(select case when p_compact then jsonb_build_object('name',t.name) else to_jsonb(t)-'owner_id' end
     from public.business_settings t where owner_id=member_id),
  'market',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',a.day) else to_jsonb(a) end) from appointments a),'[]'),
  'work',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',w.day,'entry_type',w.entry_type) else to_jsonb(w)-'owner_id' end)
    from public.business_work w where owner_id=member_id and (not p_compact or (not completed and not exists(select from appointments a where a.kind='job' and a.id=w.source_job_id)))),'[]'),
  'equipment',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(e)-'owner_id' order by lower(e.name),e.id)
    from public.business_equipment e where owner_id=member_id),'[]') end,
  'compliance',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(c)-'owner_id' order by c.due_date,c.id)
    from public.business_compliance c where owner_id=member_id),'[]') end,
  'photoVisits',case when not p_compact then coalesce((select jsonb_agg(distinct split_part(o.name,'/',2))
   from storage.objects o where o.bucket_id='business-work' and o.name like member_id::text||'/%'),'[]') end,
  'sites',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(s)-'owner_id' order by lower(s.name))
   from public.business_sites s where s.owner_id=member_id),'[]') end,
  'past',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(h) order by h.day desc nulls last) from (
   select 'job'::text kind,j.id,j.title,j.requester_id,coalesce(p.full_name,'Customer') customer,j.status,
    d.day,j.location_area work_area,
    coalesce(c.final_total,case when b.pricing_type='fixed' then b.amount end) agreed,
    c.final_total
   from public.business_completion_dates() d join public.jobs_public j on j.id=d.job_id
   join public.bids b on b.job_id=j.id and b.provider_id=member_id and b.status='accepted'
   left join public.job_completions c on c.job_id=j.id and c.provider_id=member_id
   left join public.profiles_public p on p.id=j.requester_id
   union all
   select 'booking',b.id,coalesce(l.title,'Service booking'),b.requester_id,coalesce(p.full_name,'Customer'),b.status,
    (b.completed_at at time zone 'Pacific/Auckland')::date,null::text,null::numeric,null::numeric
   from public.bookings b left join public.services_public l on l.id=b.service_id
    left join public.profiles_public p on p.id=b.requester_id
   where b.provider_id=member_id and b.status='completed'
  ) h),'[]') end,
  'customers',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(c)-'owner_id' order by lower(c.name),c.id)
    from public.business_customers c where owner_id=member_id),'[]') end,
  'connections',case when not p_compact then coalesce((select jsonb_agg(jsonb_build_object('id',c.requester_id,
    'name',coalesce(p.full_name,'Member'),'times',c.times_worked,'jobs_count',c.jobs_count,
    'bookings_count',c.bookings_count,'categories',c.categories,'first_engaged_at',c.first_engaged_at,'last_engaged_at',c.last_engaged_at) order by c.last_engaged_at desc)
    from public.connections c left join public.profiles_public p on p.id=c.requester_id
    where c.provider_id=member_id and c.requester_id<>member_id),'[]') end
 ) into result;
 return result;
end $$;
revoke all on function public.business_diary(boolean) from public,anon;
grant execute on function public.business_diary(boolean) to authenticated;
