-- Run against a disposable migrated database only, with Supabase auth roles.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare
 uid uuid:=auth.uid();
 task uuid:=gen_random_uuid();
 body jsonb:='{"name":"Tank","repeat":"year","snooze":"2025-01-01"}';
begin
 perform public.save_property_maintenance(uid,'create',task,0,'2025-01-01',body,null);
 begin
  perform public.save_property_maintenance(uid,'create',task,0,'2025-01-01',body,null);
  raise exception 'duplicate create allowed';
 exception when unique_violation then null; end;
 perform public.save_property_maintenance(uid,'edit',task,1,'2025-02-01',body,null);
 begin
  perform public.save_property_maintenance(uid,'complete',task,2,'2025-02-02',body,'10000-01-01');
  raise exception 'bad next date accepted';
 exception when check_violation then null; end;
 assert (select count(*)=1 from public.property_maintenance);
 perform public.save_property_maintenance(uid,'complete',task,2,'2025-02-02','{"cost":"15.25","who":"Me"}','2026-02-02');
 assert (select count(*)=2 from public.property_maintenance);
 assert (select details->>'cost'='15.25' from public.property_maintenance where completed);
 assert (select day='2026-02-02' and not details?'snooze' from public.property_maintenance where id=task);
 begin
  perform public.save_property_maintenance(uid,'complete',task,2,'2025-02-02',body,'2026-02-02');
  raise exception 'stale completion allowed';
 exception when no_data_found then null; end;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 assert not exists(select from public.property_maintenance);
 assert not exists(select from public.maintenance_properties);
 begin
  perform public.save_property_maintenance(auth.uid(),'remove',task,3,null,null,null);
  raise exception 'cross owner removal';
 exception when no_data_found then null; end;
 begin
  update public.property_maintenance set day='2025-02-01';
  raise exception 'direct write';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',uid::text,true);
 perform public.save_property_maintenance(uid,'remove',task,3,null,null,null);
 assert (select count(*)=1 and bool_and(completed) from public.property_maintenance);
 perform public.save_property_maintenance(uid,'create',task,0,'2025-01-01','{"name":"once","repeat":"once"}',null);
 perform public.save_property_maintenance(uid,'complete',task,1,'2025-01-02',body,null);
 assert (select count(*)=2 and bool_and(completed) from public.property_maintenance);
end $$;
rollback;
