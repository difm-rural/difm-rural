begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ declare j uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); begin
 assert public.write_listing_draft(auth.uid(),j,0,w,'save',2,'{"title":""}','["/9j/","https://example.com/trailer.jpg"]')=1;
 assert public.write_listing_draft(auth.uid(),j,0,w,'save',2,'{"title":""}','["/9j/","https://example.com/trailer.jpg"]')=1;
 assert public.write_listing_draft(auth.uid(),j,1,gen_random_uuid(),'save',3,'{"title":"Fence"}')=2;
 assert (select photos='["/9j/","https://example.com/trailer.jpg"]' and step=3 from public.private_listing_drafts where id=j);
 begin
 perform public.write_listing_draft(auth.uid(),j,1,gen_random_uuid(),'discard');
 assert false;
 exception when sqlstate 'P0D01' then null; end;
 assert not exists(select from public.services where id=j);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin assert not exists(select id from public.private_listing_drafts); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000001","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert not exists(select body from public.private_listing_drafts);
 begin
 perform public.write_listing_draft(auth.uid(),gen_random_uuid(),0,gen_random_uuid(),'save',0,'{"title":"No"}');
 assert false;
 exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims='{}';
do $$ declare j uuid; begin
 select id into strict j from public.private_listing_drafts;
 begin
  insert into public.services(id,provider_id,title,pricing_type,rate) values(j,auth.uid(),'Not ready','fixed',100);
  assert false,'A listing cannot be inserted from an unconfirmed draft';
 exception when sqlstate 'P0D01' then null; end;
 begin
   insert into storage.objects(bucket_id,name) values('service-photos',j::text||'/publish_'||gen_random_uuid()||'.jpg');
   assert false,'Autosave must not enable public uploads';
 exception when insufficient_privilege then null; end;
 assert (select revision=2 from public.private_listing_drafts where id=j);
 assert public.write_listing_draft(auth.uid(),j,2,gen_random_uuid(),'post',4,'{"title":"Trailer"}')=3;
 insert into storage.objects(bucket_id,name,owner_id) values('service-photos',j::text||'/publish_'||gen_random_uuid()||'.jpg',auth.uid()::text);
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000002',true);
 begin
   insert into storage.objects(bucket_id,name) values('service-photos',j::text||'/publish_'||gen_random_uuid()||'.jpg');
   assert false,'A different member cannot upload';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000001',true);
 perform set_config('request.jwt.claims','{"client_id":"assistant","role":"authenticated","sub":"ace00000-0000-4000-8000-000000000001"}',true);
 begin
   insert into storage.objects(bucket_id,name) values('service-photos',j::text||'/publish_'||gen_random_uuid()||'.jpg');
   assert false,'An assistant cannot upload';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claims','{}',true);
 begin
 perform public.write_listing_draft(auth.uid(),j,3,gen_random_uuid(),'save',0,'{"title":"Stale"}');
 assert false;
 exception when sqlstate 'P0D01' then null; end;
 insert into public.services(id,provider_id,title,pricing_type,rate) values(j,auth.uid(),'Trailer','fixed',100);
 assert exists(select id from public.services where id=j);
 update public.services set kind='service',location_name='Waitoki',service_towns='Wainui, Te Kūiti' where id=j;
 assert exists(select id from public.services_public where id=j and service_towns='Wainui, Te Kūiti' and latitude is null and longitude is null);
 begin
   update public.services set service_towns='12 Main Road' where id=j;
   assert false,'Public towns must not contain addresses';
 exception when check_violation then null; end;
 assert not exists(select id from public.private_listing_drafts);
 j:=gen_random_uuid();
 perform public.write_listing_draft(auth.uid(),j,0,gen_random_uuid(),'save',0,'{"title":"Test"}');
 perform public.write_listing_draft(auth.uid(),j,1,gen_random_uuid(),'discard');
 assert not exists(select id from public.private_listing_drafts);
end $$;
rollback;
