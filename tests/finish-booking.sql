begin;
insert into auth.users(id) values ('ace00000-0000-4000-8000-000000000001'),('ace00000-0000-4000-8000-000000000002'),('ace00000-0000-4000-8000-000000000003');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
insert into public.services(id,provider_id,title,pricing_type,rate)
 values('ace00000-0000-4000-8000-000000000007','ace00000-0000-4000-8000-000000000002','Mowing','fixed',75);
insert into public.bookings(service_id,requester_id,provider_id,total_amount,status,scheduled_date)
 values('ace00000-0000-4000-8000-000000000007','ace00000-0000-4000-8000-000000000001','ace00000-0000-4000-8000-000000000002',75,'confirmed','2027-01-18');
set local role authenticated;
set local request.jwt.claim.sub='ace00000-0000-4000-8000-000000000001';
do $$
declare target uuid;
begin
 select id into strict target from public.bookings where service_id='ace00000-0000-4000-8000-000000000007';
 begin
   perform public.finish_booking(target,current_date,'Not allowed',75,true);
   assert false, 'Customer cannot finish a booking';
 exception when raise_exception then null;
 end;
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000002',true);
 begin
   perform public.finish_booking(target,current_date,'Bad price',85,false);
   assert false, 'Unconfirmed price';
 exception when raise_exception then null;
 end;
 begin
   perform public.finish_booking(target,current_date,repeat('x',1001),85,true);
   assert false, 'Oversized note';
 exception when check_violation then null;
 end;
 assert (select status='confirmed' and agreed_price is null from public.bookings where id=target);
 perform public.finish_booking(target,current_date,'Trimmed edges',85,true);
 assert (select status='completed' and agreed_price is null from public.bookings where id=target);
 begin
   perform public.work_price_action(p_booking=>target,p_action=>'accept',p_change=>(public.work_price_action(p_booking=>target)->'pending'->>'id')::uuid);
   assert false, 'Cannot accept your own proposal';
 exception when raise_exception then null;
 end;
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000001',true);
 perform public.work_price_action(p_booking=>target,p_action=>'accept',p_change=>(public.work_price_action(p_booking=>target)->'pending'->>'id')::uuid);
 assert (select status='completed' and agreed_price=85 and payment_received_at is null from public.bookings where id=target);
 assert (select note='Trimmed edges' from public.booking_completions where booking_id=target);
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000001',true);
 assert (select note='Trimmed edges' from public.booking_completions where booking_id=target);
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000002',true);
 perform public.work_price_action(p_booking=>target,p_action=>'receive',p_amount=>85,p_day=>current_date);
 assert exists(select from public.service_booking_messages where booking_id=target and content='Payment marked received ✓ · $85 NZD');
 assert public.work_price_action(p_booking=>target)->'receipt'->>'amount'='85';
 begin
   perform public.set_booking_agreed_price(target,90);
   assert false, 'Paid booking is locked';
 exception when raise_exception then null;
 end;
 perform public.work_price_action(p_booking=>target,p_action=>'undo');
 assert public.work_price_action(p_booking=>target)->>'receipt' is null;
 insert into public.member_bank_details(account_name,account_number) values('Test','00-0000-0000000-00');
 assert exists(select from public.previous_job_bank_details());
 perform set_config('request.jwt.claim.sub','ace00000-0000-4000-8000-000000000003',true);
 assert not exists(select from public.previous_job_bank_details());
 assert not exists (select 1 from public.booking_completions where booking_id=target);
end $$;
rollback;
