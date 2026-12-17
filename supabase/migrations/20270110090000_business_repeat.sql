begin;
-- All fields inherit the owner-only and restrictive assistant policies.
alter table public.business_settings add column daily_enabled boolean not null default false;
alter table public.business_work
 add column entry_type text not null default 'work' check(entry_type in ('work','followup')),
 add column connection_id uuid,
 add column repeat_rule text not null default 'once'
   check(repeat_rule in ('once','weekly','fortnightly','monthly','quarterly','halfyear','yearly')),
 add column previous_id uuid,
 add unique(owner_id,previous_id),
 add foreign key(owner_id,previous_id) references public.business_work(owner_id,id) on delete set null (previous_id),
 add check(connection_id is null or (customer_id is null and entry_type='followup')),
 add check(day is not null or (repeat_rule='once' and entry_type='work'));

-- A member follow-up is a private note, never an invitation.
create policy existing_connection on public.business_work as restrictive for insert to authenticated
 with check(connection_id is null or exists(select from public.connections c
  where c.requester_id=connection_id and c.provider_id=auth.uid()));
create policy change_connection on public.business_work as restrictive for update to authenticated
 using(true) with check(connection_id is null or exists(select from public.connections c
  where c.requester_id=connection_id and c.provider_id=auth.uid()));

-- Completion and the next visit commit together. Never overwrite a visit
-- that the provider has already rescheduled, even after reopening its parent.
create function public.business_next_visit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 insert into public.business_work(owner_id,customer_id,connection_id,title,day,start_time,location,entry_type,repeat_rule,previous_id)
 values(new.owner_id,new.customer_id,new.connection_id,new.title,
  (new.day + case new.repeat_rule
    when 'weekly' then interval '7 days' when 'fortnightly' then interval '14 days'
    when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months'
    when 'halfyear' then interval '6 months' when 'yearly' then interval '1 year' end)::date,
  new.start_time,new.location,new.entry_type,new.repeat_rule,new.id)
 on conflict(owner_id,previous_id) do nothing;
 return new;
end $$;
revoke all on function public.business_next_visit() from public,anon,authenticated;
create trigger business_next_visit after update of completed on public.business_work
 for each row when (new.completed and not old.completed and new.repeat_rule<>'once')
 execute function public.business_next_visit();

-- One generic morning notification per opted-in provider. The existing
-- notification tap handler resolves the opaque notice ID after sign-in.
create index business_due on public.business_work(day,owner_id) where not completed;
create unique index business_daily_notice on public.notifications(user_id,(metadata->>'businessDay'))
 where type='business_daily';
create function public.queue_business_day(at_time timestamptz default now())
returns integer language plpgsql set search_path='' as $$
declare
 local_time timestamp:=at_time at time zone 'Pacific/Auckland';
 sent integer;
begin
 if local_time::time<time '08:00' or local_time::time>=time '11:00' then return 0; end if;
 with recipients as materialized (
  select owner_id,gen_random_uuid() notice from public.business_settings s
  where daily_enabled and exists(select from public.business_work w
    where w.owner_id=s.owner_id and not completed and w.day=local_time::date)
  for share of s skip locked
 )
 insert into public.notifications(id,user_id,type,body,metadata)
 select notice,owner_id,'business_daily','You have items due today in My Business.',
  jsonb_build_object('maintenanceNotice',notice,'businessDay',local_time::date)
 from recipients on conflict do nothing;
 get diagnostics sent=row_count;
 return sent;
end $$;
revoke all on function public.queue_business_day(timestamptz) from public,anon,authenticated;
select cron.schedule('my-business-daily','10 * * * *','select public.queue_business_day()');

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
  'work',coalesce((select jsonb_agg(case when p_compact then jsonb_build_object('day',w.day,'entry_type',w.entry_type) else to_jsonb(w)-'owner_id' end)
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
