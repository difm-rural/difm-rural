begin;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
update public.profiles set business_name='Rockgas' where id='22222222-2222-4222-8222-222222222222';
update public.ai_settings set ai_enabled=true;
insert into auth.sessions(id,user_id,oauth_client_id,created_at) values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444',now());
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select public.property_request('mail','{"senders":["owner@example.org"],"enabled":true,"retention":90}');
select public.property_request('grant','{"client":"44444444-4444-4444-8444-444444444444","read":true,"submit":true}');
select public.property_request('manual','{"key":"manual","details":{"kind":"Reminder","title":"Test","day":"2027-01-02"}}');
reset role;
-- Exercise the very first submission with the same role as the Edge Function.
-- The first new suggestion also needs to insert the inbox notification.
savepoint supplier_fixture;
create temporary table supplier_args as select property_id from public.property_channels;
grant select on supplier_args to service_role;
set local role service_role;
do $$
declare
 u uuid:='11111111-1111-4111-8111-111111111111';
 c uuid:='44444444-4444-4444-8444-444444444444';
 s uuid:='33333333-3333-4333-8333-333333333333';
 d jsonb:='{"kind":"Provider","provider":"Example Ltd t/a Test Gas","title":"Gas supplier","category":"LPG Gas Supply","phone":"0800 00 00 00","email":"supplier@example.org","account":"123456","description":"Private LPG supplier, 45 kg bottles","evidence":"Statement and delivery docket"}';
 batch jsonb; result jsonb;
begin
 batch:=jsonb_build_object('property',(select property_id from supplier_args),'updates',jsonb_build_array(jsonb_build_object('key','supplier','details',d)));
 begin
  perform public.property_bridge(u,c,s,'submit',jsonb_set(batch,'{updates,0,details,evidence}',to_jsonb(repeat('x',255))));
  raise exception 'Too much evidence accepted';
 exception when raise_exception then assert sqlerrm='Invalid field evidence';end;
 result:=public.property_bridge(u,c,s,'submit',batch);
 assert jsonb_array_length(result)=1;
 assert public.property_bridge(u,c,s,'submit',batch)=result;
end $$;
reset role;
do $$begin
 assert (select count(*)=1 from public.property_inbox where source='assistant');
 assert exists(select from public.notifications where type='property_inbox');
 assert not exists(select from public.property_network_contacts);
end $$;
rollback to supplier_fixture;
do $$
declare
 u uuid:=auth.uid(); p uuid; box uuid; o uuid; i uuid; c uuid:='44444444-4444-4444-8444-444444444444'; s uuid:='33333333-3333-4333-8333-333333333333';
 d jsonb:='{"title":"LPG","kind":"Order placed","reference":"123","provider":"Rockgas","day":"2026-12-15"}';
 batch jsonb;
begin
 select property_id,mailbox into strict p,box from public.property_channels;
 begin
  perform public.receive_property_mail(box,'unknown@example.org','0',d);
  raise exception 'Unknown sender allowed';
 exception when no_data_found then null;end;
 perform public.receive_property_mail(box,'owner@example.org','1',d);
 perform public.receive_property_mail(box,'owner@example.org','1',d);
 assert (select count(*)=1 from public.property_inbox where source='email');
 select id into strict o from public.property_inbox where source='email';
 begin
  perform public.property_bridge(u,c,s,'submit',jsonb_build_object('property',gen_random_uuid()));
  raise exception 'Wrong property';
 exception when insufficient_privilege then null;end;
 batch:=jsonb_build_object('property',p,'updates',jsonb_build_array(jsonb_build_object('key','1','details',d),jsonb_build_object('key','2','details','{"kind":"Provider","title":"Rockgas","provider":"Rockgas","preferred":"LPG"}'::jsonb)));
 perform public.property_bridge(u,c,s,'submit',batch);
 perform public.property_bridge(u,c,s,'submit',batch);
 assert (select count(*)=2 from public.property_inbox where source='assistant');
 assert (select possible_duplicate=o from public.property_inbox where source='assistant' and source_key='1');
 assert not exists(select from public.property_network_contacts);
 perform public.review_property((select jsonb_agg(jsonb_build_object('id',id,'revision',1,'action',case when source='manual' then 'dismissed' else 'accepted' end)) from public.property_inbox where possible_duplicate is null));
 assert not exists(select from public.property_maintenance);
 assert (select count(*)=1 from public.property_network_contacts);
 assert (select count(*)=2 from public.profiles);
 assert jsonb_array_length(public.property_request('profiles','{"name":"Rockgas"}'))=1;
 perform public.review_property((select jsonb_agg(jsonb_build_object('id',id,'revision',1,'action','duplicate','related',o)) from public.property_inbox where status='pending'));
 foreach i in array array[
 public.queue_property(p,'email','owner','2',d||'{"kind":"Order confirmed"}'),
 public.queue_property(p,'email','owner','3',d||'{"kind":"Delivery completed"}'),
 public.queue_property(p,'email','owner','4',d||'{"kind":"Invoice received","amount":"50","currency":"NZD"}'),
 public.queue_property(p,'email','owner','5',d||'{"kind":"Payment confirmed","amount":"50","currency":"NZD"}')] loop
  assert (select related is not null from public.property_inbox where id=i);
  perform public.review_property(jsonb_build_array(jsonb_build_object('id',i,'revision',1,'action','accepted','related',o,'details',(select details from public.property_inbox where id=i)||'{"title":"Corrected"}')));
 end loop;
 assert (select count(*)=5 and sum(expense)=50 from public.property_inbox where transaction_id=(select transaction_id from public.property_inbox where id=o) and status='accepted');
 assert (select original<>details and details->>'title'='Corrected' from public.property_inbox where id=i);
 perform public.property_request('purge',jsonb_build_object('id',(select id from public.property_inbox where status='dismissed')));
 assert (select original is null and details='{}' from public.property_inbox where status='dismissed');
 assert (select count(*)=5 from public.property_inbox where status='accepted' and details->>'title' is not null and details->>'kind'<>'Provider');
 assert jsonb_array_length(public.property_bridge(u,c,s,'activities',batch))=6;
 assert jsonb_array_length(public.property_bridge(u,c,s,'providers',batch))=1;
 assert jsonb_array_length(public.property_bridge(u,c,s,'assets',batch))=0;
 assert public.property_bridge(u,c,s,'summary',batch)->>'pending'='0';
 perform public.property_request('mail','{"enabled":false,"rotate":true,"senders":[],"retention":30}');
 assert (select mailbox<>box and not enabled from public.property_channels where owner_id=u);
 begin
  perform public.receive_property_mail(box,'owner@example.org','6',d);
  raise exception 'Disabled sender succeeded';
 exception when no_data_found then null;end;
 assert jsonb_array_length(public.property_request('suppliers','{}'))=1;
 perform public.property_request('grant',jsonb_build_object('client',c,'read',true,'submit',false));
 begin
  perform public.property_bridge(u,c,s,'submit',batch);
  raise exception 'Read grant allowed submission';
 exception when insufficient_privilege then null;end;
 perform public.property_request('grant',jsonb_build_object('client',c,'read',false,'submit',true));
 begin
  perform public.property_bridge(u,c,s,'activities',batch);
  raise exception 'Submit grant allowed read';
 exception when insufficient_privilege then null;end;
 i:=public.queue_property(p,'manual',u::text,'link','{"title":"Rockgas","provider":"Rockgas","kind":"Provider update"}');
 perform public.review_property(jsonb_build_array(jsonb_build_object('id',i,'revision',1,'action','accepted','registered','22222222-2222-4222-8222-222222222222')));
 assert (select registered is not null and preferred_for='LPG' from public.property_suppliers);
 i:=public.queue_property(p,'manual',u::text,'work','{"title":"Check pump","kind":"Maintenance completed","day":"2026-01-01"}');
 perform public.review_property(jsonb_build_array(jsonb_build_object('id',i,'revision',1,'action','accepted')));
 assert (select count(*)=1 from public.property_maintenance where completed);
 insert into public.jobs(requester_id,title,description,category,status,price_type) values(u,'Gate repair','Gate repair','Fencing & Gates','accepted','open') returning id into i;
 update public.jobs set status='completed' where id=i;
 assert exists(select from public.property_inbox where job_id=i and status='pending');
 perform public.save_property_maintenance(u,'log',gen_random_uuid(),0,'2026-02-02',jsonb_build_object('source','record:job:'||i,'name','Gate repair'),null);
 assert exists(select from public.property_inbox where job_id=i and status='linked');
 perform public.property_request('grant',jsonb_build_object('client',c,'read',false,'submit',false));
 begin
  perform public.property_bridge(u,c,s,'submit',batch);
  raise exception 'Revocation failed';
 exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"test"}';
do $$begin
 assert not exists(select from public.property_inbox);
 assert not exists(select from public.property_channels);
 begin perform public.review_property('[]');raise exception 'Assistant approval allowed';exception when insufficient_privilege then null;end;
 begin perform public.property_request('settings','{}');raise exception 'Access allowed';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
set local request.jwt.claims='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
do $$begin
 assert not exists(select from public.property_inbox);
 assert not exists(select from public.property_suppliers);
end $$;
rollback;
