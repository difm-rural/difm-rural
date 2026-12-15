begin;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare
 u uuid:=auth.uid();
 job uuid:=gen_random_uuid();
 task uuid:=gen_random_uuid();
 data jsonb:='{"name":"Roof","source":"record:job:x","repeat":"year","warranty":"2 years","followUp":"2027-01-01"}';
 path text:=u::text||'/'||job::text||'/invoice-'||gen_random_uuid()::text||'.pdf';
begin
 perform public.save_property_maintenance(u,'log',job,0,'2025-02-01',data,null);
 begin
  perform public.save_property_maintenance(u,'log',gen_random_uuid(),0,'2025-02-01',data,null);
  raise exception 'duplicate job';
 exception when unique_violation then null;end;
 perform public.save_property_maintenance(u,'record',job,1,'2025-02-02',data||'{"cost":"20"}',null);
 assert (select revision=2 and details->>'cost'='20' from public.property_maintenance where id=job);
 begin
  perform public.save_property_maintenance(u,'record',job,1,'2025-02-02',data,null);
  raise exception 'stale edit';
 exception when no_data_found then null;end;
 perform public.save_property_maintenance(u,'create',task,0,'2025-03-01','{"name":"Tank","repeat":"year"}',null);
 assert not public.owns_work_file(replace(path,job::text,task::text));
 perform public.save_property_maintenance(u,'complete',task,1,'2025-03-01',data,'2026-03-01');
 assert exists(select from public.property_maintenance where series_id=task and completed and details->>'warranty'='2 years' and details->>'followUp'='2027-01-01');
 assert not exists(select from public.property_maintenance where id=task and details?'warranty');
 insert into storage.objects(bucket_id,name) values('property-work',path);
 assert exists(select from storage.objects where name=path);
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 assert not exists(select from storage.objects where name=path);
 delete from storage.objects where name=path;
 assert not found;
 begin
  insert into storage.objects(bucket_id,name) values('property-work',replace(path,u::text,auth.uid()::text));
  raise exception 'cross-owner attachment';
 exception when insufficient_privilege then null;end;
 begin
  perform public.save_property_maintenance(auth.uid(),'record',job,2,'2025-02-02',data,null);
  raise exception 'cross-owner edit';
 exception when no_data_found then null;end;
 perform set_config('request.jwt.claim.sub',u::text,true);
 delete from storage.objects where name=path;
 assert found;
end $$;
rollback;
