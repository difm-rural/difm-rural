begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.user_activity(user_id,event_type,metadata) values
 ('ace00000-0000-4000-8000-000000000001','job_posted',
 '{"location":"123 Example Road","latitude":-36,"location_note":"Gate","category":"Fencing","price_type":"open","invited":false,"repeated":true}');
do $$ begin
 assert (select metadata='{"category":"Fencing","price_type":"open","invited":false,"repeated":true}'::jsonb
   from public.user_activity where user_id='ace00000-0000-4000-8000-000000000001' and event_type='job_posted');
end $$;
insert into public.profiles(id) select id from auth.users on conflict do nothing;
insert into public.jobs(id, requester_id, title, description, category)
 values ('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','Fence','Fix fence','Fencing');
-- The open job allows private clarification after a question, even before an offer.
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert not public.can_post_message(auth.uid(),'ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000004',null,null);
end $$;
insert into public.job_questions(job_id,asker_id,question)
 values ('ace00000-0000-4000-8000-000000000004',auth.uid(),'What size is the gate?');
insert into public.messages(job_id,sender_id,receiver_id,content)
 values ('ace00000-0000-4000-8000-000000000004',auth.uid(),'ace00000-0000-4000-8000-000000000001','Can you add a photo?');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin
 assert not exists(select from public.messages where job_id='ace00000-0000-4000-8000-000000000004');
end $$;
reset role;
insert into public.bids(id,job_id,provider_id,amount,pricing_type) values
 ('ace00000-0000-4000-8000-000000000005','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000002',100,'fixed'),('ace00000-0000-4000-8000-000000000006','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000003',120,'fixed');
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.accept_job_offer('ace00000-0000-4000-8000-000000000005');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
select public.withdraw_from_accepted_job('ace00000-0000-4000-8000-000000000004','Unavailable (tractor repair)');
do $$ begin
 assert not exists(select from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
 assert not exists(select from public.bids where id='ace00000-0000-4000-8000-000000000005');
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ declare j uuid:='ace00000-0000-4000-8000-000000000004'; b uuid:='ace00000-0000-4000-8000-000000000006';
begin
 assert (select status='paused' and accepted_at is null from public.jobs where id=j);
 assert (select status='rejected' from public.bids where id=b);
 assert public.paused_job(j)->>'reason'='Unavailable (tractor repair)';
 assert not exists(select from public.work_schedules where job_id=j);
 begin
  perform public.accept_job_offer(b);
  assert false;
 exception when raise_exception then assert sqlerrm like '%no longer open%'; end;
end $$;
savepoint paused;
do $$ declare j uuid:='ace00000-0000-4000-8000-000000000004'; begin
 begin
  insert into public.jobs(requester_id,title,description,category,repeated_from_job_id,relist_after_pause)
   values(auth.uid(),'Stale copy','Replacement','Fencing',j,gen_random_uuid());
  assert false;
 exception when raise_exception then assert sqlerrm like 'Job changed%'; end;
 assert (select status='paused' from public.jobs where id=j);
end $$;
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000001","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert not exists(select from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
 begin
  perform public.paused_job('ace00000-0000-4000-8000-000000000004');
  assert false;
 exception when insufficient_privilege then null; end;
end $$;
rollback to paused;
select public.paused_job('ace00000-0000-4000-8000-000000000004','keep',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid);
do $$ begin assert (select pause_acknowledged from public.jobs where id='ace00000-0000-4000-8000-000000000004'); end $$;
select public.paused_job('ace00000-0000-4000-8000-000000000004','close',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid);
do $$ begin assert (select status='cancelled' from public.jobs where id='ace00000-0000-4000-8000-000000000004'); end $$;
rollback to paused;
insert into public.jobs(requester_id,title,description,category,repeated_from_job_id,relist_after_pause)
 values(auth.uid(),'Fence again','Replacement','Fencing','ace00000-0000-4000-8000-000000000004',
 (public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid);
do $$ begin
 assert (select status='cancelled' from public.jobs where id='ace00000-0000-4000-8000-000000000004');
 assert (select status='open' from public.jobs where repeated_from_job_id='ace00000-0000-4000-8000-000000000004');
end $$;
rollback to paused;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin assert not exists(select from public.jobs_public where id='ace00000-0000-4000-8000-000000000004'); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.paused_job('ace00000-0000-4000-8000-000000000004','ask',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid,'ace00000-0000-4000-8000-000000000006');
do $$ begin
 begin
  perform public.paused_job('ace00000-0000-4000-8000-000000000004','accept',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid,'ace00000-0000-4000-8000-000000000006');
  assert false;
 exception when raise_exception then assert sqlerrm like '%no longer available%'; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert (select status='paused' and not location_exact from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
 assert public.paused_job('ace00000-0000-4000-8000-000000000004')->>'reason' is null;
end $$;
savepoint asked;
select public.paused_job('ace00000-0000-4000-8000-000000000004','decline',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid,'ace00000-0000-4000-8000-000000000006');
do $$ begin assert public.paused_job('ace00000-0000-4000-8000-000000000004')#>>'{offers,0,response}'='declined'; end $$;
rollback to asked;
select public.paused_job('ace00000-0000-4000-8000-000000000004','confirm',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid,'ace00000-0000-4000-8000-000000000006');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.paused_job('ace00000-0000-4000-8000-000000000004','accept',(public.paused_job('ace00000-0000-4000-8000-000000000004')->>'revision')::uuid,'ace00000-0000-4000-8000-000000000006');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert not exists(select from public.job_withdrawals);
 assert (select status='accepted' from public.bids where id='ace00000-0000-4000-8000-000000000006');
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin
 assert (select reason='Unavailable (tractor repair)' from public.job_withdrawals where job_id='ace00000-0000-4000-8000-000000000004');
 assert (select status='accepted' and not location_exact from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
end $$;
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000002","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert public.is_assistant_token();
 assert not exists(select from public.job_withdrawals);
end $$;
set local request.jwt.claims='{}';
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
select public.work_price_action(p_bid=>'ace00000-0000-4000-8000-000000000006',p_action=>'propose',p_amount=>115,p_expected=>120);
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ declare b uuid:='ace00000-0000-4000-8000-000000000006'; t jsonb;
begin
 t:=public.work_price_action(p_bid=>b);
 assert (t->>'total')::numeric=120;
 perform public.work_price_action(p_bid=>b,p_action=>'accept',p_change=>(t->'pending'->>'id')::uuid);
 assert (public.work_price_action(p_bid=>b)->>'total')::numeric=115;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
select public.confirm_job('ace00000-0000-4000-8000-000000000006',now()+interval '1 day','bank_transfer',
 E'Please pay by bank transfer.\nAccount name: Test\nAccount number: 000-000\nReference: Fence',null);
do $$ begin
 assert exists(select from public.messages where content like '%Payment: $115 by bank transfer%');
 assert not exists(select from public.previous_job_bank_details()),'Never infer saved details from chat';
 insert into public.member_bank_details(account_name,account_number) values('Test','00-0000-0000000-00');
 assert (select account_name='Test' and account_number='00-0000-0000000-00' from public.previous_job_bank_details());
 begin
  perform public.finish_job('ace00000-0000-4000-8000-000000000004','Test',110,false);
  raise exception 'Missing agreement accepted';
 exception when raise_exception then assert sqlerrm like 'Confirm the final total%'; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin
 begin
  perform public.finish_job('ace00000-0000-4000-8000-000000000004','Unauthorised',110,true);
  raise exception 'Former provider completed the job';
 exception when raise_exception then assert sqlerrm like 'Only the booked provider%'; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
select public.finish_job('ace00000-0000-4000-8000-000000000004','Fixed gate',110,true);
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ declare b uuid:='ace00000-0000-4000-8000-000000000006'; t jsonb;
begin
 t:=public.work_price_action(p_bid=>b);
 assert (t->'pending'->>'amount')::numeric=110 and (t->>'total')::numeric=115;
 perform public.work_price_action(p_bid=>b,p_action=>'accept',p_change=>(t->'pending'->>'id')::uuid);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert exists(select from jsonb_array_elements(public.business_diary(false)->'past') h
   where h->>'id'='ace00000-0000-4000-8000-000000000004' and (h->>'agreed')::numeric=110 and (h->>'final_total')::numeric=110);
 assert not (public.business_diary(true)::text like '%final_total%');
 begin
  insert into public.business_work(owner_id,connection_id,source_job_id,title,day,invoice_amount)
   values(auth.uid(),'ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000004','Stale invoice',current_date,120);
  raise exception 'Stale invoice issued';
 exception when sqlstate 'P0802' then null; end;
 insert into public.business_work(owner_id,connection_id,source_job_id,title,day,invoice_amount)
   values(auth.uid(),'ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000004','Reconciled invoice',current_date,110);
 insert into public.business_work(owner_id,title,day,agreed_amount) values(auth.uid(),'Waived fee',current_date,0);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ begin
 assert not exists(select from public.previous_job_bank_details());
 assert (select note='Fixed gate' and final_total=110 from public.job_completions where job_id='ace00000-0000-4000-8000-000000000004');
 assert (select amount=120 and payment_sorted_at is null from public.bids where id='ace00000-0000-4000-8000-000000000006');
 assert (select status='completed' from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin assert not exists(select from public.job_completions); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ declare b uuid:='ace00000-0000-4000-8000-000000000006';
begin
 begin
  perform public.work_price_action(p_bid=>b,p_action=>'receive',p_amount=>120,p_day=>current_date);
  assert false,'Original bid is stale';
 exception when raise_exception then null; end;
 perform public.work_price_action(p_bid=>b,p_action=>'receive',p_amount=>110,p_day=>current_date);
 assert exists(select from public.messages where content='Payment marked received ✓ · $110 NZD');
 assert (public.work_price_action(p_bid=>b)->'receipt'->>'amount')::numeric=110;
 begin
  perform public.work_price_action(p_bid=>b,p_action=>'propose',p_expected=>110,p_amount=>130);
  assert false,'Paid job is locked';
 exception when raise_exception then null; end;
end $$;
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000003","role":"authenticated","client_id":"test-client"}';
do $$ begin
 assert public.is_assistant_token() and not exists(select from public.job_completions);
 assert not exists(select from public.member_bank_details);
 begin
  perform public.previous_job_bank_details();
  assert false,'Assistant read payment settings';
 exception when insufficient_privilege then null;
 end;
 begin
  perform public.work_price_action(p_bid=>'ace00000-0000-4000-8000-000000000006');
  assert false,'Assistant read private prices';
 exception when insufficient_privilege then null;
 end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000001","role":"authenticated","client_id":"test-client"}';
do $$ begin assert public.is_assistant_token() and not exists(select from public.user_activity where event_type='job_posted'); end $$;
rollback;
