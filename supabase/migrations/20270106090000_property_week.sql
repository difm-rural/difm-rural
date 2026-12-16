begin;
-- Reuse the existing owner-only policy, including its assistant-token exclusion.
alter table public.maintenance_push_settings
 add column weekly_enabled boolean not null default false,
 add column dismissed_season text check(length(dismissed_season)<=40);

-- No member can dispatch. pg_cron serialises executions of this job.
create function public.queue_property_week(at_time timestamptz default now())
returns integer language plpgsql set search_path='' as $$
declare
 local_time timestamp:=at_time at time zone 'Pacific/Auckland';
 today date:=local_time::date;
 sent integer;
begin
 if extract(isodow from today)<>1 or local_time::time<time '09:00' or local_time::time>=time '12:00' then return 0; end if;
 with owners as materialized (
  select s.owner_id,p.id as property_id,gen_random_uuid() as notice
  from public.maintenance_push_settings s
  join public.maintenance_properties p on p.owner_id=s.owner_id and p.is_primary
  where s.weekly_enabled and not exists(
   select from public.notifications n where n.user_id=s.owner_id and n.type='property_weekly'
    and n.metadata->>'propertyWeek'=today::text)
  for share of s skip locked
 ), summary as (
  select o.*,
   (select count(*) from public.property_maintenance t where t.property_id=o.property_id and not t.completed
    and (t.day<=today+6 or
         (t.details ? 'checkMonths' and public.maintenance_push_event(t.day,t.details||'{"reminder":"off"}'::jsonb,today+6) is not null))
   ) as tasks,
   (select count(*) from public.property_inbox i where i.property_id=o.property_id and i.status='pending') as waiting
  from owners o
 )
 insert into public.notifications(id,user_id,type,body,metadata)
 select notice,owner_id,'property_weekly',
  'This week in My Property · '||concat_ws(' · ',
   case when tasks>0 then tasks||case when tasks=1 then ' task due or overdue' else ' tasks due or overdue' end end,
   case when waiting>0 then waiting||' awaiting review' end),
  jsonb_build_object('maintenanceNotice',notice,'propertyWeek',today)
 from summary where tasks+waiting>0;
 get diagnostics sent=row_count;
 return sent;
end $$;
revoke all on function public.queue_property_week(timestamptz) from public,anon,authenticated;
select cron.schedule('my-property-weekly','5 * * * *','select public.queue_property_week()');
commit;
