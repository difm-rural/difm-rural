-- Disposable migrated database only. Hold member and role constant while
-- changing the client_id claim. Never use a real token or existing member.
begin;
insert into auth.users(id) values ('11111111-1111-4111-8111-111111111111');
insert into public.profiles(id) values ('11111111-1111-4111-8111-111111111111') on conflict do nothing;
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
do $$
declare
 member uuid:=auth.uid();
 asset uuid:=gen_random_uuid();
 task uuid:=gen_random_uuid();
 history uuid:=gen_random_uuid();
 details jsonb:='{"name":"Service","repeat":"once","notes":"Private"}';
 action text;
 setup jsonb:='{"step":1,"areas":{"water":true},"equipment":["Quad bike"],"input":"","ai":{"tools":["Grok Bot"]}}';
begin
 assert not public.is_assistant_token();
 perform public.save_property_setup(member,0,setup,false);
 assert (select draft=setup and preferences is null from public.property_setup);
 assert not exists(select from public.property_network_areas);
 assert not exists(select from public.property_assets);
 perform public.save_property_asset(member,asset,0,'Tractor','machinery','Example','Private',false);
 perform public.save_property_maintenance(member,'create',task,0,'2025-01-01',details,null);
 perform public.save_property_maintenance(member,'log',history,0,'2025-01-01',details,null);
 assert (select count(*)=1 from public.maintenance_properties);
 assert (select count(*)=1 from public.property_assets);
 assert (select count(*)=2 from public.property_maintenance);

 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated','client_id','test-client')::text,true);
 assert auth.uid()=member and public.is_assistant_token();
 assert not exists(select from public.property_setup);
 begin
  perform public.save_property_setup(member,1,setup,true);
  raise exception 'Assistant finished setup';
 exception when insufficient_privilege then null; end;
 assert not exists(select from public.maintenance_properties);
 assert not exists(select from public.property_assets);
 assert not exists(select from public.property_maintenance);
 foreach action in array array['create','log','edit','complete','remove','record'] loop
  begin
   perform public.save_property_maintenance(member,action,
    case when action in ('create','log') then gen_random_uuid() when action='record' then history else task end,
    case when action in ('create','log') then 0 else 1 end,'2025-01-02',details,null);
   raise exception 'Assistant maintenance % succeeded',action;
  exception when insufficient_privilege then null; end;
 end loop;
 foreach action in array array['create','edit','remove'] loop
  begin
   perform public.save_property_asset(member,case when action='create' then gen_random_uuid() else asset end,
    case when action='create' then 0 else 1 end,'Mower','machinery','','',action='remove');
   raise exception 'Assistant asset % succeeded',action;
  exception when insufficient_privilege then null; end;
 end loop;

 perform set_config('request.jwt.claims',jsonb_build_object('sub',member,'role','authenticated')::text,true);
 assert (select count(*)=2 and bool_and(revision=1) from public.property_maintenance);
 assert (select count(*)=1 and bool_and(name='Tractor') from public.property_assets);
 perform public.save_property_maintenance(member,'remove',task,1,null,null,null);
 perform public.save_property_asset(member,asset,1,'','','','',true);
 assert not exists(select from public.property_assets);
 assert (select count(*)=1 from public.property_maintenance);
 perform public.save_property_setup(member,1,setup,true);
 assert (select draft is null and preferences=setup->'ai' and revision=2 from public.property_setup);
 assert (select active from public.property_network_areas where area='water');
 assert (select count(*)=1 and bool_and(name='Quad bike') from public.property_assets);
 begin
  perform public.save_property_setup(member,1,setup,false);
  raise exception 'Stale setup accepted';
 exception when no_data_found then null; end;
 begin
  perform public.save_property_setup(member,2,setup||'{"areas":{"water":false}}',true);
  raise exception 'Duplicate asset accepted';
 exception when unique_violation then null; end;
 assert (select active from public.property_network_areas where area='water');
 assert (select revision=2 from public.property_setup);
end $$;
rollback;
