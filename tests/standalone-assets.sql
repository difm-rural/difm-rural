-- Disposable database only. Test ownership, lazy setup and asset references.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
do $$
declare
 actor uuid:=auth.uid();
 a uuid:=gen_random_uuid();
 b uuid:=gen_random_uuid();
 task uuid:=gen_random_uuid();
 body jsonb:=jsonb_build_object('asset','Tractor','savedAssetId',a,'name','Service','repeat','once');
begin
 perform public.save_property_asset(actor,a,0,'Tractor','machinery','123','Private',false);
 perform public.save_property_asset(actor,b,0,'Tractor','machinery','','',false);
 assert (select count(*)=2 from public.property_assets);
 assert not exists(select from public.property_maintenance);
 assert (select count(*)=1 from public.maintenance_properties);
 perform public.save_property_asset(actor,b,1,'','','','',true);
 perform public.save_property_asset(actor,a,1,'Red tractor','machinery','123','Private',false);
 begin
  perform public.save_property_asset(actor,a,1,'Stale','','','',false);
  raise exception 'stale edit';
 exception when no_data_found then null; end;
 perform set_config('request.jwt.claim.sub','22222222-2222-4222-8222-222222222222',true);
 assert not exists(select from public.property_assets);
 begin
  perform public.save_property_maintenance(auth.uid(),'create',task,0,'2025-01-01',body,null);
  raise exception 'cross-owner link';
 exception when foreign_key_violation then null; end;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform public.save_property_maintenance(actor,'create',task,0,'2025-01-01',body,null);
 perform public.save_property_maintenance(actor,'complete',task,1,'2025-01-02',body,null);
 begin
  perform public.save_property_asset(actor,a,2,'','','','',true);
  raise exception 'deleted asset with history';
 exception when foreign_key_violation then null; end;
 assert (select name='Red tractor' from public.property_assets);
 assert (select completed and details->>'savedAssetId'=a::text from public.property_maintenance);
end $$;
rollback;
