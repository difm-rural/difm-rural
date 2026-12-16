begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select public.save_property_maintenance(auth.uid(),'create',gen_random_uuid(),0,'2028-12-15',
 '{"name":"Private tractor","hours":"250","targetHours":"500","readOn":"2026-12-06","checkMonths":"3","reminder":"off"}',null);
do $$ begin
 begin
  perform public.queue_property_week();
  raise exception 'client could dispatch weekly summaries';
 exception when insufficient_privilege then null; end;
end $$;
insert into public.maintenance_push_settings(owner_id,enabled) values (auth.uid(),true);
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert public.is_assistant_token();
 assert not exists(select from public.maintenance_push_settings);
 update public.maintenance_push_settings set weekly_enabled=true,dismissed_season='Summer-2027';
 assert not found;
end $$;
reset role;
do $$
declare morning timestamptz:='2027-03-01 09:05 Pacific/Auckland';
begin
 assert exists(select from public.maintenance_push_settings where enabled and not weekly_enabled and dismissed_season is null);
 assert public.queue_property_week(morning)=0;
 update public.maintenance_push_settings set enabled=false,weekly_enabled=true;
 assert public.queue_property_week(morning-interval '7 days')=0;
 assert public.queue_property_week(morning-interval '1 hour')=0;
 assert public.queue_property_week(morning)=1;
 assert public.queue_property_week(morning+interval '1 hour')=0;
 assert public.queue_property_week(morning+interval '1 day')=0;
 assert exists(select from public.notifications where type='property_weekly' and metadata->>'maintenanceNotice'=id::text and body like '%1 task%' and body not like '%tractor%');
end $$;
rollback;
