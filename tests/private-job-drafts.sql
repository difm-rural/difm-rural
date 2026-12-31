begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ declare j uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); begin
 assert public.write_job_draft(auth.uid(),j,0,w,'save',2,'{"title":""}','["/9j/"]')=1;
 assert public.write_job_draft(auth.uid(),j,0,w,'save',2,'{"title":""}','["/9j/"]')=1;
 assert public.write_job_draft(auth.uid(),j,1,gen_random_uuid(),'save',3,'{"title":"Fence"}')=2;
 assert (select photos='["/9j/"]' and step=3 from public.private_job_drafts where id=j);
 begin
 perform public.write_job_draft(auth.uid(),j,1,gen_random_uuid(),'discard');
 assert false;
 exception when sqlstate 'P0D01' then null; end;
 assert not exists(select from public.jobs where id=j);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin assert not exists(select id from public.private_job_drafts); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000001","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert not exists(select body from public.private_job_drafts);
 begin
 perform public.write_job_draft(auth.uid(),gen_random_uuid(),0,gen_random_uuid(),'save',0,'{"title":"No"}');
 assert false;
 exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims='{}';
do $$ declare j uuid; begin
 select id into strict j from public.private_job_drafts;
 assert public.write_job_draft(auth.uid(),j,2,gen_random_uuid(),'post',4,'{"title":"Fence","area_polygon":[[0,1],[2,3],[4,5]],"area_hectares":2}')=3;
 begin
 perform public.write_job_draft(auth.uid(),j,3,gen_random_uuid(),'save',0,'{"title":"Stale"}');
 assert false;
 exception when sqlstate 'P0D01' then null; end;
 insert into public.jobs(id,requester_id,title,description,category) values(j,auth.uid(),'Fence','Repair fence','Fencing');
 assert (select area_hectares=2 and jsonb_array_length(area_polygon)=3 from public.jobs where id=j);
 assert not exists(select id from public.private_job_drafts);
 j:=gen_random_uuid();
 perform public.write_job_draft(auth.uid(),j,0,gen_random_uuid(),'save',0,'{"title":"Test"}');
 perform public.write_job_draft(auth.uid(),j,1,gen_random_uuid(),'discard');
 assert not exists(select id from public.private_job_drafts);
end $$;
rollback;
