begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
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
insert into public.bids(id,job_id,provider_id,amount) values
 ('ace00000-0000-4000-8000-000000000005','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000002',100),('ace00000-0000-4000-8000-000000000006','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000003',120);
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.accept_job_offer('ace00000-0000-4000-8000-000000000005');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
select public.withdraw_from_accepted_job('ace00000-0000-4000-8000-000000000004','Unavailable (tractor repair)');
do $$ begin
 assert (select status='open' from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
 assert not exists(select from public.bids where id='ace00000-0000-4000-8000-000000000005');
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.accept_job_offer('ace00000-0000-4000-8000-000000000006');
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
select public.confirm_job('ace00000-0000-4000-8000-000000000006',now()+interval '1 day','bank_transfer',
 E'Please pay by bank transfer.\nAccount name: Test\nAccount number: 000-000\nReference: Fence',null);
do $$ begin
 assert (select account_name='Test' and account_number='000-000' from public.previous_job_bank_details());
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
do $$ begin
 assert not exists(select from public.previous_job_bank_details());
 assert (select note='Fixed gate' and final_total=110 from public.job_completions where job_id='ace00000-0000-4000-8000-000000000004');
 assert (select amount=120 and payment_sorted_at is null from public.bids where id='ace00000-0000-4000-8000-000000000006');
 assert (select status='completed' from public.jobs_public where id='ace00000-0000-4000-8000-000000000004');
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ begin assert not exists(select from public.job_completions); end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000003","role":"authenticated","client_id":"test-client"}';
do $$ begin assert public.is_assistant_token() and not exists(select from public.job_completions); end $$;
rollback;
