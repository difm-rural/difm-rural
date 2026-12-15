begin;

-- Account-level opt-in, independent of OS permissions and calendar visibility.
create table public.maintenance_push_settings (
 owner_id uuid primary key references auth.users(id) on delete cascade,
 enabled boolean not null default false
);
alter table public.maintenance_push_settings enable row level security;
revoke all on public.maintenance_push_settings from public,anon,authenticated;
grant select,insert,update on public.maintenance_push_settings to authenticated;
create policy own_maintenance_push on public.maintenance_push_settings
 for all to authenticated using(owner_id=(select auth.uid()) and not public.is_assistant_token())
 with check(owner_id=(select auth.uid()) and not public.is_assistant_token());

-- Keep delivery state separate from the task revision and the readable inbox.
create table public.maintenance_push_log (
 task_id uuid references public.property_maintenance(id) on delete cascade,
 event_key text not null,
 primary key(task_id,event_key)
);
alter table public.maintenance_push_log enable row level security;
revoke all on public.maintenance_push_log from public,anon,authenticated;

-- Mirror reminderDay in shared/maintenance.ts. Ignore malformed legacy data
-- per task so a bad reading cannot stop other owners' notifications.
create function public.maintenance_push_event(d date, info jsonb, today date)
returns text language plpgsql stable set search_path='' as $$
declare
 reminder date;
 meter date;
 snooze date;
 reached boolean:=false;
 kind text;
begin
 if info->>'checkMonths' in ('1','3','6') and info->>'readOn' ~ '^\d{4}-\d{2}-\d{2}$' then
  meter:=(info->>'readOn')::date;
  reached:=(info->>'hours')::numeric >= (info->>'targetHours')::numeric;
  if reached then
   if meter<=today then return 'target:'||d::text||':'||(info->>'targetHours'); end if;
   return null;
  end if;
  meter:=(meter+make_interval(months=>(info->>'checkMonths')::integer))::date;
 end if;
 reminder:=d-case info->>'reminder' when 'day' then 0 when 'week' then 7
   when 'two' then 14 when 'month' then 28 end;
 -- A missed meter check must not swallow the later service estimate.
 if meter is not null and (reminder is null or (meter<reminder and today<reminder)) then
  reminder:=meter;
  kind:='check';
 else
  kind:='date';
 end if;
 if reminder is null then return null; end if;
 if info->>'snooze' ~ '^\d{4}-\d{2}-\d{2}$' then snooze:=(info->>'snooze')::date; end if;
 reminder:=greatest(reminder,snooze);
 if reminder<=today then return kind||':'||reminder::text; end if;
 return null;
exception when data_exception then return null;
end $$;
revoke all on function public.maintenance_push_event(date,jsonb,date) from public,anon,authenticated;

create function public.queue_maintenance_push(at_time timestamptz default now())
returns integer language plpgsql set search_path='' as $$
declare
 local_time timestamp:=at_time at time zone 'Pacific/Auckland';
 sent integer;
begin
 if local_time::time<time '09:00' or local_time::time>=time '18:00' then return 0; end if;
 with due as materialized (
  select t.id,t.owner_id,public.maintenance_push_event(t.day,t.details,local_time::date) as event_key
  from public.property_maintenance t
  join public.maintenance_push_settings s on s.owner_id=t.owner_id and s.enabled
  join public.maintenance_properties p on p.id=t.property_id and p.is_primary
  where not t.completed
  for share of t,s skip locked
 ), claimed as (
  insert into public.maintenance_push_log(task_id,event_key)
  select id,event_key from due where event_key is not null
  on conflict do nothing returning task_id,event_key
 ), grouped as (
 select gen_random_uuid() as notice_id,d.owner_id,
  case when count(*)>1 then 'You have maintenance reminders in My Property.'
       when min(c.event_key) like 'check:%' then 'Time to check your hour meter. Update the reading in My Property.'
       when min(c.event_key) like 'target:%' then 'A service is due. Open My Property for details.'
       else 'You have a maintenance reminder in My Property.' end as body
 from claimed c join due d on d.id=c.task_id group by d.owner_id
 )
 insert into public.notifications(id,user_id,type,body,metadata)
 select notice_id,owner_id,'maintenance_reminder',body,jsonb_build_object('maintenanceNotice',notice_id)
 from grouped;
 get diagnostics sent=row_count;
 return sent;
end $$;
revoke all on function public.queue_maintenance_push(timestamptz) from public,anon,authenticated;
select cron.schedule('property-maintenance-push','*/15 * * * *','select public.queue_maintenance_push()');
commit;
