begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
insert into public.jobs(id, requester_id, title, description, category,latitude,longitude)
 values ('ace00000-0000-4000-8000-000000000004','ace00000-0000-4000-8000-000000000001','Fence','Fix fence','Fencing',-35.72431,174.31623);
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
do $$ begin
 assert public.business_home() = '{"listings":1,"live":1}'::jsonb;
end $$;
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
do $$ declare a uuid; b uuid; d date:=(now() at time zone 'Pacific/Auckland')::date+1; begin
 assert exists(select from public.business_schedule_points() where kind='job' and latitude=-35.72431 and longitude=174.31623);
 assert public.business_diary()::text not like '%174.31623%';
 insert into public.business_work(owner_id,title,day,timing,map_pin) values(auth.uid(),'North',d,'morning','-35.72,174.31') returning id into a;
 insert into public.business_work(owner_id,title,day) values(auth.uid(),'South',d) returning id into b;
 begin
  perform public.business_rain_delay(d,d+1,jsonb_build_array(jsonb_build_object('id',a,'revision',1),jsonb_build_object('id',b,'revision',2)));
  raise exception 'stale batch';
 exception when serialization_failure then null; end;
 assert (select count(*) from public.business_work where id in (a,b) and day=d)=2;
 assert public.business_rain_delay(d,d+1,jsonb_build_array(jsonb_build_object('id',a,'revision',1),jsonb_build_object('id',b,'revision',1)))=2;
 assert (select count(*) from public.business_work where id in (a,b) and day=d+1 and revision=2)=2;
 assert public.business_diary(true)::text not like '%174.31%';
 delete from public.business_work where id in (a,b);
end $$;
do $$ declare source_id uuid; begin
 insert into public.business_work(owner_id,title,day,repeat_rule,quote_amount,agreed_amount,invoice_amount,invoice_due,invoice_ref,received_amount)
 values(auth.uid(),'Trim hedges','2027-02-01','weekly',195,180,180,'2027-02-15','Private-123',50)
 returning id into source_id;
 assert public.business_diary()->'work' @> '[{"invoice_ref":"Private-123","received_amount":50}]'::jsonb;
 assert public.business_diary(true)::text not like '%invoice%';
 assert public.business_home() @> '{"outstanding":1,"name":"Northland Services"}'::jsonb;
 assert public.business_home()::text not like '%Private%';
 assert public.business_home()::text not like '%amount%';
 begin
  insert into public.business_work(owner_id,title,invoice_amount,invoice_ref) values(auth.uid(),'Another',300,'private-123');
  raise exception 'duplicate invoice number';
 exception when unique_violation then null; end;
 begin
  update public.business_work set received_amount=181 where id=source_id;
  raise exception 'overpayment allowed';
 exception when check_violation then null; end;
 begin
  update public.business_work set entry_type='followup' where id=source_id;
  raise exception 'billing allowed on follow-up';
 exception when check_violation then null; end;
 update public.business_work set completed=true where id=source_id;
 assert public.business_home()->>'outstanding'='1';
 update public.business_work set received_amount=invoice_amount where id=source_id;
 assert public.business_home()->>'outstanding'='0';
 assert exists(select from public.business_work where previous_id=source_id and quote_amount is null
   and agreed_amount is null and invoice_amount is null and received_amount is null and invoice_ref is null);
end $$;
do $$ declare machine uuid:='aa100000-0000-4000-8000-000000000001'; parent uuid; begin
 insert into public.business_equipment(owner_id,id,name,due_date) values(auth.uid(),machine,'Private tractor','2028-04-15');
 insert into public.business_compliance(owner_id,equipment_id,name,due_date) values(auth.uid(),machine,'Private warrant','2028-04-08');
 insert into public.business_work(owner_id,title,equipment_id,work_area,day,repeat_rule)
 values(auth.uid(),'Harrow',machine,'Kamo','2028-04-05','weekly') returning id into parent;
 update public.business_work set completed=true where id=parent;
 assert exists(select from public.business_work where previous_id=parent and work_area='Kamo' and equipment_id=machine);
 assert public.business_diary()#>>'{equipment,0,name}'='Private tractor';
 assert public.business_diary()#>>'{compliance,0,name}'='Private warrant';
 assert public.business_diary(true)::text not like '%Private%';
 assert public.business_home()::text not like '%Private%';
 begin delete from public.business_equipment where id=machine; raise exception 'deleted linked equipment';
 exception when foreign_key_violation then null; end;
end $$;
do $$ declare parent uuid; begin
 insert into public.business_work(owner_id,title,day,repeat_rule,entry_type,notes)
 values(auth.uid(),'Ring customer','2028-01-31','monthly','followup','Private') returning id into parent;
 update public.business_work set completed=true where id=parent;
 assert exists(select from public.business_work where previous_id=parent and day='2028-02-29'
   and entry_type='followup' and notes='' and not completed);
 update public.business_work set day='2028-03-01' where previous_id=parent;
 update public.business_work set completed=false where id=parent;
 update public.business_work set completed=true where id=parent;
 assert (select count(*)=1 and min(day)='2028-03-01' from public.business_work where previous_id=parent);
 assert public.business_diary(true)::text not like '%Ring customer%';
 begin
  insert into public.business_work(owner_id,title,day,entry_type,connection_id)
  values(auth.uid(),'Invalid','2027-03-01','followup','ace00000-0000-4000-8000-000000000003');
  raise exception 'unconnected customer';
 exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ begin
 assert public.queue_business_day('2028-02-29 19:10+00')=0;
 assert public.queue_business_day('2028-04-01 08:10+13')=0;
 update public.business_settings set renewal_enabled=true;
 assert public.queue_business_day('2028-04-01 08:10+13')=1;
 assert public.queue_business_day('2028-04-01 09:10+13')=0;
 assert public.queue_business_day('2028-04-02 09:10+12')=0;
 update public.business_settings set daily_enabled=true;
 assert public.queue_business_day('2028-02-29 18:10+00')=0;
 assert public.queue_business_day('2028-02-29 19:10+00')=1;
 assert public.queue_business_day('2028-02-29 20:10+00')=0;
 assert exists(select from public.notifications where type='business_daily' and body not like '%Ring customer%');
end $$;
set local role authenticated;
do $$ declare
 customer uuid:='ace00000-0000-4000-8000-000000000001';
 job uuid:='ace00000-0000-4000-8000-000000000004';
 site uuid;
 linked uuid;
begin
 insert into public.business_sites(owner_id,name,connection_id,hazards) values(auth.uid(),'Camden',customer,'Electric gate') returning id into site;
 insert into public.business_sites(owner_id,name,connection_id) values(auth.uid(),'Other block',customer);
 assert jsonb_array_length(public.business_diary()->'sites')=2;
 assert public.business_diary(true)::text not like '%Electric gate%';

 insert into public.business_work(owner_id,title,day,connection_id,site_id,source_job_id,repeat_rule)
 values(auth.uid(),'Linked','2027-03-01',customer,site,job,'weekly') returning id into linked;
 begin
  insert into public.business_work(owner_id,title,connection_id,source_job_id) values(auth.uid(),'Duplicate',customer,job);
  raise exception 'duplicate link allowed';
 exception when unique_violation then null; end;
 begin
  insert into public.business_work(owner_id,title,connection_id,source_job_id) values(auth.uid(),'Wrong',customer,gen_random_uuid());
  raise exception 'unassigned job allowed';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.business_work(owner_id,title,customer_id,site_id) values(auth.uid(),'Wrong','11111111-2222-4333-8444-555555555555',site);
  raise exception 'cross customer property allowed';
 exception when insufficient_privilege then null; end;
 begin
  perform public.business_rain_delay('2027-03-01','2099-10-01',jsonb_build_array(jsonb_build_object('id',linked,'revision',1)));
  raise exception 'marketplace link moved';
 exception when serialization_failure then null; end;
 update public.business_work set completed=true where id=linked;
 assert exists(select from public.business_work where previous_id=linked and site_id=site and source_job_id is null);
end $$;
savepoint completed_import;
reset role;
update public.jobs set status='completed' where id='ace00000-0000-4000-8000-000000000004';
set local role authenticated;
do $$ begin
 assert public.business_diary()->'past' @> '[{"kind":"job","title":"Fence"}]'::jsonb;
end $$;
rollback to completed_import;
select public.withdraw_from_accepted_job('ace00000-0000-4000-8000-000000000004','Unavailable');
do $$ begin
 assert jsonb_array_length(public.business_diary()->'market')=1;
 assert not exists(select from public.business_schedule_points() where kind='job');
 begin
  insert into public.business_work(owner_id,title,connection_id,source_job_id)
    values(auth.uid(),'After withdrawal','ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000004');
  raise exception 'withdrawn job linked';
 exception when insufficient_privilege then null; end;
 assert public.business_diary()#>>'{market,0,kind}'='booking';
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert not exists(select from public.business_equipment);
 assert not exists(select from public.business_compliance);
 assert not exists(select from public.business_customers);
 assert public.business_diary()->'work'='[]'::jsonb;
 begin
  insert into public.business_compliance(owner_id,equipment_id,name,due_date)
  values(auth.uid(),'aa100000-0000-4000-8000-000000000001','Invalid','2028-04-08');
  raise exception 'cross-owner equipment';
 exception when foreign_key_violation then null; end;
 begin
  insert into public.business_work(owner_id,title,customer_id) values(auth.uid(),'Wrong','11111111-2222-4333-8444-555555555555');
  raise exception 'cross-owner link';
 exception when foreign_key_violation then null; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
reset role;
insert into public.bookings(service_id,requester_id,provider_id,total_amount,status,scheduled_date)
 values('ace00000-0000-4000-8000-000000000007','ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000002',75,'completed','2027-01-19');
set local role authenticated;
insert into public.business_work(owner_id,title,day,entry_type,connection_id)
 values(auth.uid(),'Call back','2027-03-01','followup','ace00000-0000-4000-8000-000000000001');
insert into public.business_work(owner_id,title,connection_id,quote_amount)
 values(auth.uid(),'Private quote','ace00000-0000-4000-8000-000000000001',75);
do $$ begin
 assert public.business_diary()->'past' @> '[{"kind":"booking","status":"completed"}]'::jsonb;
 assert public.business_diary()->'work' @> '[{"title":"Private quote","quote_amount":75}]'::jsonb;
 assert public.business_diary()->'work' @> '[{"title":"Call back","entry_type":"followup"}]'::jsonb;
end $$;
update public.business_work set documents='{"quote":{"status":"Ready"},"copies":{"quote":[{"text":"Version one"}]}}',quote_ref='Q-0001',revision=revision+1 where title='Private quote';
do $$ begin
 assert public.business_diary(true)::text not like '%Version one%';
 assert public.business_diary()::text like '%Version one%';
 begin
  update public.business_work set documents=null,revision=revision+1 where title='Private quote';
  raise exception 'lost issue history';
 exception when insufficient_privilege then null; end;
 begin
  update public.business_work set documents=jsonb_set(documents,'{copies,quote,0,text}','"changed"'),revision=revision+1 where title='Private quote';
  raise exception 'overwritten issue history';
 exception when insufficient_privilege then null; end;
 update public.business_work set documents=jsonb_insert(documents,'{copies,quote,1}','{"text":"Version two"}'),revision=revision+1 where title='Private quote';
 assert public.business_diary()::text like '%Version two%';
end $$;
insert into public.business_work(owner_id,id,title,started_at,actual_hours,materials)
 values(auth.uid(),'ace00000-0000-4000-8000-000000000088','Field check',now(),1.25,'Wire');
insert into storage.objects(bucket_id,name) values('business-work','ace00000-0000-4000-8000-000000000002/ace00000-0000-4000-8000-000000000088/before-ace00000-0000-4000-8000-000000000099.jpg');
do $$ begin
 assert exists(select from storage.objects where bucket_id='business-work');
 assert public.business_diary()->'work' @> '[{"title":"Field check","actual_hours":1.25,"materials":"Wire"}]'::jsonb;
 assert public.business_diary(true)::text not like '%Wire%';
 assert public.business_diary()->'photoVisits' @> '["ace00000-0000-4000-8000-000000000088"]'::jsonb;
 begin delete from public.business_work where title='Field check';
 raise exception 'orphaned photos'; exception when sqlstate 'P0701' then null; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$ begin
 assert not exists(select from storage.objects where bucket_id='business-work');
 assert not exists(select from public.business_sites);
 assert not exists(select from public.business_work);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
do $$ declare
 a uuid:='a0000000-2222-4000-8000-000000000099';
 m uuid:='aa100000-0000-4000-8000-000000000001';
 t uuid:=gen_random_uuid(); w uuid:=gen_random_uuid(); d date:=(now() at time zone 'Pacific/Auckland')::date;
begin
 perform public.save_property_asset(auth.uid(),a,0,'Tractor','machinery','MX','Private location',false);
 perform public.save_property_maintenance(auth.uid(),'create',t,0,d+400,jsonb_build_object(
  'savedAssetId',a,'name','Service','hours','250','readOn',d-5,'targetHours','500','checkMonths','3','notes','Secret gate'),null);
 assert public.link_business_equipment(m,1,a)=m;
 begin perform public.link_business_equipment(null,0,a);
  raise exception 'duplicate link'; exception when unique_violation then null; end;
 insert into public.business_work(owner_id,id,equipment_id,title,day) values(auth.uid(),w,m,'Secret customer',d);
 update public.business_work set completed=true,work_date=d,actual_hours=8,machine_use=jsonb_build_object('asset',a,'meter',286,'hours',3.5) where id=w;
 assert (select details->>'hours'='286' and details->>'targetHours'='500' and revision=2 from public.property_maintenance where id=t);
 assert (select hours=3.5 from public.equipment_log where work_id=w);
 perform public.add_equipment_log(gen_random_uuid(),m,a,d-1,'Property','Fuel',1,270,42);
 assert (select details->>'hours'='286' from public.property_maintenance where id=t);
 assert public.equipment_overview(m,null)::text not like '%Secret%';
 assert public.equipment_overview(null,a)->>'machine'=m::text;
 assert jsonb_array_length(public.equipment_overview(m,null)->'log')=2;
 assert public.business_diary(true)::text not like '%machine_use%';
 assert public.business_diary()::text like '%'||a::text||'%';
 assert public.link_business_equipment(m,2,null)=m;
 begin perform public.add_equipment_log(gen_random_uuid(),m,a,d,'Business','Usage',1,300,null);
  raise exception 'stale link'; exception when sqlstate 'P0801' then null; end;
 perform public.add_equipment_log(gen_random_uuid(),m,null,d,'Business','Usage',2,310,null);
 m:=public.link_business_equipment(null,0,a);
 update public.business_equipment set unavailable_until=d+1, revision=revision+1 where id=m;
 assert public.equipment_overview(null,a)->>'machine'=m::text;
 assert public.equipment_overview(null,a)->>'owner'=auth.uid()::text;
 assert (select details->>'hours'='286' from public.property_maintenance where id=t);
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000003';
do $$ begin
 assert not exists(select from public.equipment_log);
 begin perform public.link_business_equipment(null,0,'a0000000-2222-4000-8000-000000000099');
 raise exception 'other asset linked'; exception when insufficient_privilege then null; end;
end $$;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000002';
set local request.jwt.claims='{"sub":"ace00000-0000-4000-8000-000000000002","role":"authenticated","client_id":"assistant-test"}';
do $$ begin
 assert not exists(select from public.business_settings);
 assert not exists(select from public.business_equipment);
 assert not exists(select from public.business_compliance);
 assert not exists(select from public.business_customers);
 assert not exists(select from public.business_sites);
 assert not exists(select from public.business_work);
 begin assert not exists(select from storage.objects where bucket_id='business-work');
 exception when insufficient_privilege then null; end;
 begin insert into storage.objects(bucket_id,name) values('business-work','ace00000-0000-4000-8000-000000000002/ace00000-0000-4000-8000-000000000088/after-ace00000-0000-4000-8000-000000000099.jpg');
 raise exception 'assistant photo'; exception when insufficient_privilege then null; end;
 update public.business_work set title='Changed';
 assert not found;
 delete from public.business_customers;
 assert not found;
 begin insert into public.business_equipment(owner_id,name) values(auth.uid(),'Blocked'); raise exception 'assistant equipment';
 exception when insufficient_privilege then null; end;
 begin insert into public.business_compliance(owner_id,name,due_date) values(auth.uid(),'Blocked',current_date); raise exception 'assistant compliance';
 exception when insufficient_privilege then null; end;
 begin perform public.business_completion_dates(); raise exception 'assistant read job dates';
 exception when insufficient_privilege then null; end;
 begin insert into public.business_sites(owner_id,name,customer_id) values(auth.uid(),'Blocked','11111111-2222-4333-8444-555555555555');
 raise exception 'assistant saved property'; exception when insufficient_privilege then null; end;
 assert not exists(select from public.equipment_log);
 begin perform public.equipment_overview(null,null); raise exception 'assistant read meters';
 exception when insufficient_privilege then null; end;
 begin perform public.link_business_equipment(null,0,null); raise exception 'assistant linked';
 exception when insufficient_privilege then null; end;
 begin perform public.add_equipment_log(gen_random_uuid(),null,null,current_date,'Business','Fuel',null,null,5); raise exception 'assistant logged';
 exception when insufficient_privilege then null; end;
 begin perform public.business_schedule_points(); raise exception 'assistant read points';
 exception when insufficient_privilege then null; end;
 begin perform public.business_rain_delay(current_date,current_date+2,'[]'); raise exception 'assistant moved work';
 exception when insufficient_privilege then null; end;
 begin perform public.business_home(); raise exception 'assistant read home';
 exception when insufficient_privilege then null; end;
 begin perform public.business_diary(); raise exception 'assistant read diary';
 exception when insufficient_privilege then null; end;
 begin insert into public.business_customers(owner_id,name) values(auth.uid(),'Blocked'); raise exception 'assistant saved';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
