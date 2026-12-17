begin;
-- A private diary. No customer account, marketplace job, chat or notification
-- is created by adding a contact or an appointment here.
create table public.business_settings (
 owner_id uuid primary key references auth.users on delete cascade,
 name text not null check(length(trim(name)) between 1 and 100),
 services text not null default '' check(length(services)<=180),
 area text not null default '' check(length(area)<=100),
 revision integer not null default 1
);
create table public.business_customers (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 100),
 phone text not null default '' check(length(phone)<=40),
 email text not null default '' check(length(email)<=254),
 location text not null default '' check(length(location)<=240),
 notes text not null default '' check(length(notes)<=1200),
 revision integer not null default 1,
 primary key(owner_id,id)
);
create table public.business_work (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 customer_id uuid,
 title text not null check(length(trim(title)) between 1 and 120),
 day date check(day between '1900-01-01' and '9900-12-31'),
 start_time time check(start_time < time '24:00' and day is not null or start_time is null),
 location text not null default '' check(length(location)<=240),
 notes text not null default '' check(length(notes)<=1200),
 completed boolean not null default false,
 revision integer not null default 1,
 primary key(owner_id,id),
 foreign key(owner_id,customer_id) references public.business_customers(owner_id,id)
);
create index business_customer_work on public.business_work(owner_id,customer_id);
do $$
declare t text;
begin
 foreach t in array array['business_settings','business_customers','business_work'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select,insert,update,delete on public.%I to authenticated',t);
  execute format('create policy member_only on public.%I for all to authenticated using (owner_id=auth.uid()) with check (owner_id=auth.uid())',t);
  execute format('create policy no_assistants on public.%I as restrictive for all using (not public.is_assistant_token()) with check (not public.is_assistant_token())',t);
 end loop;
end $$;

-- Use the same visibility rules as job details. Only the accepted provider
-- sees an assignment. An offer withdrawal immediately removes it from here.
create function public.business_diary(p_compact boolean default false) returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 member_id uuid := auth.uid();
 result jsonb;
begin
 perform public.refuse_assistant_token();
 if member_id is null then raise exception 'Sign in first.'; end if;
 with assignments as (
  select 'job'::text kind,j.id,j.title,j.requester_id,j.scheduled_date::text requested,
   null::text delivery, s.arrival_start_at arrival,j.status
  from public.bids b join public.jobs_public j on j.id=b.job_id
  left join public.work_schedules s on s.job_id=j.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status='accepted' and j.status in ('accepted','in_progress','awaiting_completion')
  union all
  select 'booking',b.id,coalesce(l.title,'Service booking'),b.requester_id,b.scheduled_date::text,
   b.delivery_date::text,s.arrival_start_at,b.status
  from public.bookings b left join public.services_public l on l.id=b.service_id
  left join public.work_schedules s on s.booking_id=b.id and s.provider_id=member_id
  where b.provider_id=member_id and b.status in ('confirmed','in_progress','awaiting_completion','cancellation_requested')
 ), appointments as (
  select a.kind,a.id,a.title,coalesce(p.full_name,'Customer') customer,a.status,
   coalesce(to_char(a.arrival at time zone 'Pacific/Auckland','YYYY-MM-DD'),a.delivery) as day,
   to_char(a.arrival at time zone 'Pacific/Auckland','HH24:MI') start_time,a.requested
  from assignments a left join public.profiles_public p on p.id=a.requester_id
 )
 select jsonb_build_object(
  'settings',(select case when p_compact then jsonb_build_object('name',t.name) else to_jsonb(t)-'owner_id' end
     from public.business_settings t where owner_id=member_id),
  'market',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',a.day) else to_jsonb(a) end) from appointments a),'[]'),
  'work',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',w.day) else to_jsonb(w)-'owner_id' end)
    from public.business_work w where owner_id=member_id and (not p_compact or not completed)),'[]'),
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
