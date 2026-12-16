begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.jobs(id, requester_id, title, description, category)
 values ('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','Fence','Fix fence','Fencing');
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
rollback;
