begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
insert into public.jobs(id, requester_id, title, description, category)
 values ('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','Fence','Fix fence','Fencing');
insert into public.bids(id,job_id,provider_id,amount) values
 ('ace00000-0000-4000-8000-000000000005','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000002',100),('ace00000-0000-4000-8000-000000000006','ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000003',120);
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
select public.accept_job_offer('ace00000-0000-4000-8000-000000000005');
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';

reset role;
insert into public.work_schedules(job_id,requester_id,provider_id,arrival_start_at,arrival_end_at,expected_complete_at,set_by)
 values('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000002',
 '2027-01-13 20:15+00','2027-01-13 22:00+00','2027-01-14 01:00+00','ace00000-0000-4000-8000-000000000002');
insert into public.services(id,provider_id,title,pricing_type,rate)
 values('ace00000-0000-4000-8000-000000000007','ace00000-0000-4000-8000-000000000002','Mowing','fixed',75);
insert into public.bookings(service_id,requester_id,provider_id,total_amount,status,scheduled_date)
 values('ace00000-0000-4000-8000-000000000007','ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000002',75,'confirmed','2027-01-18');
set local role authenticated;
insert into public.business_settings(owner_id,name) values(auth.uid(),'Northland Services');
insert into public.business_customers(owner_id,id,name,phone) values(auth.uid(),'11111111-2222-4333-8444-555555555555','Private customer','1234567');
insert into public.business_work(owner_id,title,customer_id,day,start_time,notes)
 values(auth.uid(),'Mowing','11111111-2222-4333-8444-555555555555','2027-01-14','09:30','Private note');
do $$ declare d jsonb; begin
 d:=public.business_diary();
 assert d#>>'{work,0,title}'='Mowing';
 assert d#>>'{customers,0,name}'='Private customer';
 assert d->'market' @> '[{"kind":"job","title":"Fence","day":"2027-01-14","start_time":"09:15"}]'::jsonb;
 assert d->'market' @> '[{"kind":"booking","requested":"2027-01-18","day":null}]'::jsonb;
 assert d#>>'{settings,name}'='Northland Services';
 assert public.business_diary(true)::text not like '%Private%';
 update public.business_work set completed=true;
 assert public.business_diary(true)->'work'='[]'::jsonb;
 assert public.business_diary()->'work'->0->>'completed'='true';
end $$;
select public.withdraw_from_accepted_job('ace00000-0000-4000-8000-000000000004','Unavailable');
do $$ begin
 assert jsonb_array_length(public.business_diary()->'market')=1;
 assert public.business_diary()#>>'{market,0,kind}'='booking';
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert not exists(select from public.business_customers);
 assert public.business_diary()->'work'='[]'::jsonb;
 begin
  insert into public.business_work(owner_id,title,customer_id) values(auth.uid(),'Wrong','11111111-2222-4333-8444-555555555555');
  raise exception 'cross-owner link';
 exception when foreign_key_violation then null; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000002","role":"authenticated","client_id":"assistant-test"}';
do $$ begin
 assert not exists(select from public.business_settings);
 assert not exists(select from public.business_customers);
 assert not exists(select from public.business_work);
 update public.business_work set title='Changed';
 assert not found;
 delete from public.business_customers;
 assert not found;
 begin perform public.business_diary(); raise exception 'assistant read diary';
 exception when insufficient_privilege then null; end;
 begin insert into public.business_customers(owner_id,name) values(auth.uid(),'Blocked'); raise exception 'assistant saved';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
