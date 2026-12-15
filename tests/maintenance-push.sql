begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select public.save_property_maintenance(auth.uid(),'create',gen_random_uuid(),0,'2028-12-15',
 '{"name":"Private tractor","hours":"250","targetHours":"500","readOn":"2026-11-30","checkMonths":"3","reminder":"week"}',null);
do $$ begin
 begin
  insert into public.maintenance_push_settings values ('22222222-2222-4222-8222-222222222222',true);
  raise exception 'cross-account opt-in';
 exception when insufficient_privilege then null; end;
 begin
  perform public.queue_maintenance_push();
  raise exception 'client could dispatch';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$
declare morning timestamptz:='2027-02-28 09:00 Pacific/Auckland';
begin
 assert public.queue_maintenance_push(morning)=0;
 insert into public.maintenance_push_settings values ('11111111-1111-4111-8111-111111111111',true);
 assert public.queue_maintenance_push(morning-interval '1 day')=0;
 assert public.queue_maintenance_push(morning-interval '15 min')=0;
 assert public.queue_maintenance_push(morning)=1;
 assert public.queue_maintenance_push(morning+interval '15 min')=0;
 assert (select body like '%hour meter%' and body not like '%tractor%' from public.notifications);
 update public.property_maintenance set details=details||'{"snooze":"2027-03-07"}';
 assert public.queue_maintenance_push(morning)=0;
 assert public.queue_maintenance_push(morning+interval '7 days')=1;
 update public.property_maintenance set details=details||'{"hours":"501","snooze":"2028-01-01"}';
 assert public.queue_maintenance_push(morning+interval '8 days')=1;
 assert public.queue_maintenance_push(morning+interval '9 days')=0;
 update public.property_maintenance set completed=true;
 assert public.queue_maintenance_push(morning+interval '10 days')=0;
 assert public.maintenance_push_event('2028-12-15','{"readOn":"2026-11-30","checkMonths":"3","reminder":"week"}','2028-12-08')='date:2028-12-08';
 insert into public.property_maintenance(id,owner_id,property_id,series_id,day,details)
 select gen_random_uuid(),owner_id,id,gen_random_uuid(),'2027-07-01','{"name":"Private","reminder":"day"}'
 from public.maintenance_properties cross join generate_series(1,2);
 assert public.queue_maintenance_push('2027-07-01 08:59 Pacific/Auckland')=0;
 assert public.queue_maintenance_push('2027-07-01 09:00 Pacific/Auckland')=1;
 assert public.queue_maintenance_push('2027-07-01 09:15 Pacific/Auckland')=0;
 assert exists(select 1 from public.notifications where body like '%reminders%' and metadata->>'maintenanceNotice'=id::text);
 assert public.maintenance_push_event('2027-07-08','{"reminder":"week"}','2027-07-01')='date:2027-07-01';
 assert public.maintenance_push_event('2027-07-08','{"reminder":"off"}','2027-07-08') is null;
 assert public.maintenance_push_event('2027-07-08','{"readOn":"2027-99-99","checkMonths":"3"}','2027-07-08') is null;
end $$;
rollback;
