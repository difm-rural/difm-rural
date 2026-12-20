begin;
-- A provider's own directions and safety notes. No data is read from My Property.
create table public.business_sites (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 customer_id uuid,
 connection_id uuid,
 name text not null check(length(trim(name)) between 1 and 100),
 location text not null default '' check(length(location)<=240),
 entrance text not null default '' check(length(entrance)<=240),
 access_notes text not null default '' check(length(access_notes)<=600),
 hazards text not null default '' check(length(hazards)<=600),
 preferred_contact text not null default '' check(length(preferred_contact)<=100),
 requirements text not null default '' check(length(requirements)<=600),
 revision integer not null default 1,
 primary key(owner_id,id),
 foreign key(owner_id,customer_id) references public.business_customers(owner_id,id),
 check(num_nonnulls(customer_id,connection_id)=1)
);
alter table public.business_sites enable row level security;
revoke all on public.business_sites from public,anon,authenticated;
grant select,insert,update,delete on public.business_sites to authenticated;
create policy member_only on public.business_sites for all to authenticated
 using(owner_id=auth.uid()) with check(owner_id=auth.uid());
create policy no_assistants on public.business_sites as restrictive for all
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

alter table public.business_work
 add column site_id uuid,
 add column source_job_id uuid,
 add foreign key(owner_id,site_id) references public.business_sites(owner_id,id),
 add unique(owner_id,source_job_id),
 add check(source_job_id is null or (connection_id is not null and entry_type='work'));

-- An accepted provider can record work before the first job creates a connection.
create function public.business_customer_allowed(member uuid) returns boolean
language plpgsql stable security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 return exists(select from public.connections c where c.provider_id=auth.uid() and c.requester_id=member)
  or exists(select from public.bookings b where b.provider_id=auth.uid() and b.requester_id=member
    and b.status in ('confirmed','in_progress','awaiting_completion','cancellation_requested','completed'))
  or exists(select from public.bids b join public.jobs_public j on j.id=b.job_id
    where b.provider_id=auth.uid() and b.status='accepted' and j.requester_id=member
     and j.status in ('accepted','in_progress','awaiting_completion','completed'));
end $$;
revoke all on function public.business_customer_allowed(uuid) from public,anon;
grant execute on function public.business_customer_allowed(uuid) to authenticated;
drop policy existing_connection on public.business_work;
drop policy change_connection on public.business_work;
create policy existing_connection on public.business_work as restrictive for insert to authenticated
 with check(connection_id is null or public.business_customer_allowed(connection_id));
create policy site_connection on public.business_sites as restrictive for insert to authenticated
 with check(connection_id is null or public.business_customer_allowed(connection_id));

create function public.check_business_links() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 if tg_table_name='business_sites' then
  if new.customer_id is distinct from old.customer_id or new.connection_id is distinct from old.connection_id then
   raise exception 'Cannot transfer a property' using errcode='42501';
  end if;
  return new;
 end if;
 if tg_op='UPDATE' then
  if new.source_job_id is distinct from old.source_job_id or
    (old.source_job_id is not null and new.connection_id is distinct from old.connection_id) then
   raise exception 'Cannot transfer a job record' using errcode='42501';
  end if;
  if new.connection_id is distinct from old.connection_id and new.connection_id is not null and
     not public.business_customer_allowed(new.connection_id) then
   raise exception 'Invalid customer' using errcode='42501';
  end if;
 elsif new.source_job_id is not null and not exists(
  select from public.bids b join public.jobs_public j on j.id=b.job_id
  where j.id=new.source_job_id and j.requester_id=new.connection_id and b.provider_id=auth.uid()
    and b.status='accepted' and j.status in ('accepted','in_progress','awaiting_completion','completed')) then
  raise exception 'Only the accepted provider may link this job' using errcode='42501';
 end if;
 if new.site_id is not null and not exists(select from public.business_sites s
   where s.owner_id=new.owner_id and s.id=new.site_id and s.customer_id is not distinct from new.customer_id
   and s.connection_id is not distinct from new.connection_id) then
  raise exception 'Property belongs to another customer' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.check_business_links() from public,anon,authenticated;
create trigger keep_site_customer before update on public.business_sites for each row execute function public.check_business_links();
create trigger check_work_links before insert or update on public.business_work for each row execute function public.check_business_links();

-- Only the date is missing from jobs_public. Never expose a raw job or address.
create function public.business_completion_dates() returns table(job_id uuid,day date)
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 return query select j.id,(j.completed_at at time zone 'Pacific/Auckland')::date
  from public.jobs j join public.bids b on b.job_id=j.id
  where b.provider_id=auth.uid() and b.status='accepted' and j.status='completed' and public.can_view_job(j.id);
end $$;
revoke all on function public.business_completion_dates() from public,anon;
grant execute on function public.business_completion_dates() to authenticated;

-- Repeats keep the site, never the unique marketplace job reference.
create or replace function public.business_next_visit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 insert into public.business_work(owner_id,customer_id,connection_id,title,day,start_time,location,entry_type,repeat_rule,previous_id,work_area,equipment_id,site_id)
 values(new.owner_id,new.customer_id,new.connection_id,new.title,
  (new.day + case new.repeat_rule
    when 'weekly' then interval '7 days' when 'fortnightly' then interval '14 days'
    when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months'
    when 'halfyear' then interval '6 months' when 'yearly' then interval '1 year' end)::date,
  new.start_time,new.location,new.entry_type,new.repeat_rule,new.id,new.work_area,new.equipment_id,new.site_id)
 on conflict(owner_id,previous_id) do nothing;
 return new;
end $$;
revoke all on function public.business_next_visit() from public,anon,authenticated;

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
    d.day,j.location_area work_area,case when b.pricing_type='fixed' then b.amount end agreed
   from public.business_completion_dates() d join public.jobs_public j on j.id=d.job_id
   join public.bids b on b.job_id=j.id and b.provider_id=member_id and b.status='accepted'
   left join public.profiles_public p on p.id=j.requester_id
   union all
   select 'booking',b.id,coalesce(l.title,'Service booking'),b.requester_id,coalesce(p.full_name,'Customer'),b.status,
    (b.completed_at at time zone 'Pacific/Auckland')::date,null::text,null::numeric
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
commit;
