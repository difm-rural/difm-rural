begin;
create table public.business_equipment (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 reference text not null default '' check(length(reference)<=100),
 due_date date check(due_date between '1900-01-01' and '9900-12-31'),
 notes text not null default '' check(length(notes)<=1200),
 revision integer not null default 1,
 primary key(owner_id,id)
);
create table public.business_compliance (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 reference text not null default '' check(length(reference)<=100),
 equipment_id uuid,
 due_date date not null check(due_date between '1900-01-01' and '9900-12-31'),
 notes text not null default '' check(length(notes)<=1200),
 revision integer not null default 1,
 primary key(owner_id,id),
 foreign key(owner_id,equipment_id) references public.business_equipment(owner_id,id)
);
do $$
declare t text;
begin
 foreach t in array array['business_equipment','business_compliance'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy member_only on public.%I for all to authenticated using (owner_id=auth.uid()) with check (owner_id=auth.uid())',t);
  execute format('create policy no_assistants on public.%I as restrictive for all using (not public.is_assistant_token()) with check (not public.is_assistant_token())',t);
 end loop;
end $$;
alter table public.business_work
 add column equipment_id uuid,
 add column work_area text not null default '' check(length(work_area)<=100),
 add foreign key(owner_id,equipment_id) references public.business_equipment(owner_id,id);
alter table public.business_settings add column renewal_enabled boolean not null default false;

-- Keep the travel area and assigned equipment on the next private visit.
create or replace function public.business_next_visit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 insert into public.business_work(owner_id,customer_id,connection_id,title,day,start_time,location,entry_type,repeat_rule,previous_id,work_area,equipment_id)
 values(new.owner_id,new.customer_id,new.connection_id,new.title,
  (new.day + case new.repeat_rule
    when 'weekly' then interval '7 days' when 'fortnightly' then interval '14 days'
    when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months'
    when 'halfyear' then interval '6 months' when 'yearly' then interval '1 year' end)::date,
  new.start_time,new.location,new.entry_type,new.repeat_rule,new.id,new.work_area,new.equipment_id)
 on conflict(owner_id,previous_id) do nothing;
 return new;
end $$;
revoke all on function public.business_next_visit() from public,anon,authenticated;

-- Separate opt-in, same daily deduplication and opaque notification link.
create or replace function public.queue_business_day(at_time timestamptz default now())
returns integer language plpgsql set search_path='' as $$
declare
 local_time timestamp:=at_time at time zone 'Pacific/Auckland';
 sent integer;
begin
 if local_time::time<time '08:00' or local_time::time>=time '11:00' then return 0; end if;
 with recipients as materialized (
  select owner_id,gen_random_uuid() notice from public.business_settings s
  where (daily_enabled and exists(select from public.business_work w
    where w.owner_id=s.owner_id and not completed and w.day=local_time::date))
   or (renewal_enabled and exists(
    select from public.business_equipment e where e.owner_id=s.owner_id
     and e.due_date in (local_time::date,local_time::date+7,local_time::date+30)
    union all
    select from public.business_compliance c where c.owner_id=s.owner_id
     and c.due_date in (local_time::date,local_time::date+7,local_time::date+30)
   ))
  for share of s skip locked
 )
 insert into public.notifications(id,user_id,type,body,metadata)
 select notice,owner_id,'business_daily','Check your schedule or upcoming renewals in My Business.',
  jsonb_build_object('maintenanceNotice',notice,'businessDay',local_time::date)
 from recipients on conflict do nothing;
 get diagnostics sent=row_count;
 return sent;
end $$;
revoke all on function public.queue_business_day(timestamptz) from public,anon,authenticated;

-- Only the full provider diary gets operational details.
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
   null::text delivery, s.arrival_start_at arrival,j.status,j.location_area::text work_area
  from public.bids b join public.jobs_public j on j.id=b.job_id
  left join public.work_schedules s on s.job_id=j.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status='accepted' and j.status in ('accepted','in_progress','awaiting_completion')
  union all
  select 'booking',b.id,coalesce(l.title,'Service booking'),b.requester_id,b.scheduled_date::text,
   b.delivery_date::text,s.arrival_start_at,b.status,null::text
  from public.bookings b left join public.services_public l on l.id=b.service_id
  left join public.work_schedules s on s.booking_id=b.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status in ('confirmed','in_progress','awaiting_completion','cancellation_requested')
 ), appointments as (
  select a.kind,a.id,a.title,coalesce(p.full_name,'Customer') customer,a.status,a.work_area,
   coalesce(to_char(a.arrival at time zone 'Pacific/Auckland','YYYY-MM-DD'),a.delivery) as day,
   to_char(a.arrival at time zone 'Pacific/Auckland','HH24:MI') start_time,a.requested
  from assignments a left join public.profiles_public p on p.id=a.requester_id
 )
 select jsonb_build_object(
  'settings',(select case when p_compact then jsonb_build_object('name',t.name) else to_jsonb(t)-'owner_id' end
     from public.business_settings t where owner_id=member_id),
  'market',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',a.day) else to_jsonb(a) end) from appointments a),'[]'),
  'work',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',w.day,'entry_type',w.entry_type) else to_jsonb(w)-'owner_id' end)
    from public.business_work w where owner_id=member_id and (not p_compact or not completed)),'[]'),
  'equipment',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(e)-'owner_id' order by lower(e.name),e.id)
    from public.business_equipment e where owner_id=member_id),'[]') end,
  'compliance',case when not p_compact then coalesce((select jsonb_agg(to_jsonb(c)-'owner_id' order by c.due_date,c.id)
    from public.business_compliance c where owner_id=member_id),'[]') end,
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
