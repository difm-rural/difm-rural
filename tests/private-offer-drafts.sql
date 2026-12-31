begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
insert into public.jobs(id,requester_id,title,description,category)
 values('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','Paint gates','Prep and paint','Fencing & Gates');
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ declare j uuid:='ace00000-0000-4000-8000-000000000004'; w uuid:=gen_random_uuid();
 b jsonb:='{"items":[{"amount":"","label":"Labour"}],"message":"Private"}';
begin
 assert public.write_offer_draft(auth.uid(),j,0,w,'save',b)=1;
 assert public.write_offer_draft(auth.uid(),j,0,w,'save',b)=1;
 assert not exists(select from public.bids where job_id=j);
 assert (select body=b from public.private_offer_drafts where job_id=j);
 begin
  perform public.write_offer_draft(auth.uid(),j,0,gen_random_uuid(),'discard');
  assert false;
 exception when sqlstate 'P0D01' then null; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ begin assert not exists(select body from public.private_offer_drafts); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin assert not exists(select body from public.private_offer_drafts); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000002","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert not exists(select body from public.private_offer_drafts);
 begin
  perform public.write_offer_draft(auth.uid(),'ace00000-0000-4000-8000-000000000004',1,gen_random_uuid(),'discard');
  assert false;
 exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claims='{}';
do $$ declare j uuid:='ace00000-0000-4000-8000-000000000004'; w uuid:=gen_random_uuid();
 b jsonb:='{"items":[{"amount":"100","label":"Labour"}]}';
begin
 assert public.write_offer_draft(auth.uid(),j,1,w,'post',b)=2;
 assert public.write_offer_draft(auth.uid(),j,2,gen_random_uuid(),'discard')=3;
 assert (select body is null from public.private_offer_drafts where job_id=j);
 begin
  insert into public.bids(id,job_id,provider_id,amount,pricing_type,line_items) values(w,j,auth.uid(),100,'fixed','[{"amount":100,"label":"Labour"}]');
  assert false;
 exception when sqlstate 'P0D01' then null; end;
 w:=gen_random_uuid();
 assert public.write_offer_draft(auth.uid(),j,3,w,'post',b)=4;
 insert into public.bids(id,job_id,provider_id,amount,pricing_type,line_items) values(w,j,auth.uid(),100,'fixed','[{"amount":100,"label":"Labour"}]');
 assert not exists(select body from public.private_offer_drafts);
 begin
  perform public.write_offer_draft(auth.uid(),j,0,gen_random_uuid(),'save',b);
  assert false;
 exception when sqlstate 'P0D02' then null; end;
end $$;
-- A different provider is still writing when the requester closes the job.
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
select public.write_offer_draft(auth.uid(),'ace00000-0000-4000-8000-000000000004',0,gen_random_uuid(),'save','{"items":[{}]}'::jsonb);
reset role;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
update public.jobs set status='cancelled' where id='ace00000-0000-4000-8000-000000000004';
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ declare j uuid:='ace00000-0000-4000-8000-000000000004'; begin
 begin
  perform public.write_offer_draft(auth.uid(),j,1,gen_random_uuid(),'post','{"items":[{}]}');
  assert false;
 exception when sqlstate 'P0D02' then null; end;
 assert not exists(select from public.bids where provider_id=auth.uid());
 assert public.write_offer_draft(auth.uid(),j,1,gen_random_uuid(),'discard')=2;
end $$;
rollback;
