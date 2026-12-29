begin;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
update public.ai_settings set ai_enabled=true;
insert into public.ai_tool_calls(user_id,tool,status) values
 ('11111111-1111-4111-8111-111111111111','search_jobs','ok'),
 ('22222222-2222-4222-8222-222222222222','other_member','ok');
insert into auth.sessions(id,user_id,oauth_client_id,created_at) values('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444',now());
create function pg_temp.bridge(op text,args jsonb default '{}') returns jsonb language sql as $$
 select public.business_bridge('11111111-1111-4111-8111-111111111111','44444444-4444-4444-8444-444444444444','33333333-3333-4333-8333-333333333333',op,args);
$$;
set local role service_role;
do $$ begin
 begin perform pg_temp.bridge('visits');raise exception 'Default access';exception when insufficient_privilege then null;end;
end $$;
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
select public.business_request('access','{"client":"44444444-4444-4444-8444-444444444444","suggest":true}');
do $$ declare summary jsonb; begin
 assert public.assistant_activity(true)#>>'{calls,0,tool}'='search_jobs';
 assert jsonb_array_length(public.assistant_activity(true)->'calls')=1;
 assert public.assistant_activity()->'calls'='[]'::jsonb;
 summary:=public.assistant_permission_summary();
 assert summary#>>'{access,44444444-4444-4444-8444-444444444444,business_suggest}'='1';
 assert summary#>>'{access,44444444-4444-4444-8444-444444444444,business_read}'='0';
 assert summary#>>'{access,44444444-4444-4444-8444-444444444444,property_read}'='0';
 assert not exists(select from public.maintenance_properties where owner_id=auth.uid());
end $$;
set local role service_role;
do $$ declare
 req jsonb:='{"key":"c","details":{"kind":"Customer","name":"Jo","phone":"021999999"}}';
 r jsonb;
begin
 begin perform pg_temp.bridge('customers');raise exception 'Unexpected read';exception when insufficient_privilege then null;end;
 r:=pg_temp.bridge('suggest',req);
 assert r=pg_temp.bridge('suggest',req);
 begin perform pg_temp.bridge('suggest',jsonb_set(req,'{details,name}','"Other"'));raise exception 'Replay';exception when unique_violation then null;end;
 begin perform pg_temp.bridge('suggest','{"key":"z","details":{"kind":"Customer","name":"Jo","status":"Approved"}}');raise exception 'Unknown field';exception when invalid_parameter_value then null;end;
end $$;
set local role authenticated;
do $$ declare r jsonb; a jsonb;
begin
 r:=public.business_request('list','{}');
 assert r->>'pending'='1';
 assert not exists(select from public.business_customers);
 assert public.assistant_activity()->>'business'='1';
 assert public.assistant_activity(true)::text not like '%021999999%';
 a:=jsonb_build_object('id',r#>>'{items,0,id}','owner',auth.uid(),'details',r#>'{items,0,details}');
 begin perform public.review_business_suggestion('approve',jsonb_set(a,'{details,kind}','"Message draft"'));
  raise exception 'Changed type';exception when invalid_parameter_value then null;end;
 begin perform public.review_business_suggestion('approve',jsonb_set(a,'{details,phone}','"oops"'));
  raise exception 'Invalid phone';exception when invalid_parameter_value then null;end;
 perform public.review_business_suggestion('approve',jsonb_set(a,'{details,name}','"Jo Smith"'));
 assert (select name='Jo Smith' from public.business_customers);
 assert public.assistant_activity()->>'business'='0';
 r:=public.review_business_suggestion('list',jsonb_build_object('owner',auth.uid(),'history',true));
 assert r#>>'{items,0,details,name}'='Jo Smith' and r#>>'{items,0,original,name}'='Jo';
 begin perform public.business_request('approve',a);raise exception 'Duplicate approval';exception when no_data_found then null;end;
 assert (select count(*)=1 from public.business_customers);
 insert into public.business_work(owner_id,title,customer_id,completed,work_date,notes,location) select auth.uid(),'Mowing',id,true,current_date,'Secret','Secret' from public.business_customers;
 perform public.business_request('access','{"client":"44444444-4444-4444-8444-444444444444","read":true,"suggest":true}');
end $$;
set local role service_role;
do $$ declare w jsonb; c jsonb;
begin
 assert pg_temp.bridge('suggest','{"key":"c","details":{"kind":"Customer","name":"Jo","phone":"021999999"}}')->>'submitted'='true';
 w:=pg_temp.bridge('visits');
 c:=pg_temp.bridge('customers');
 assert w::text not like '%Secret%' and c::text not like '%021999999%';
 perform pg_temp.bridge('suggest',jsonb_build_object('key','i','details',jsonb_build_object('kind','Invoice draft','amount','250.50','work',w#>>'{items,0,id}')));
 perform pg_temp.bridge('suggest',jsonb_build_object('key','u','details',jsonb_build_object('kind','Customer update','customer',c#>>'{items,0,id}','name','Proposed')));
 perform pg_temp.bridge('suggest','{"key":"a","details":{"kind":"Appointment","day":"2099-01-01","time":"09:30","title":"Fence"}}');
 perform pg_temp.bridge('suggest','{"key":"w","details":{"kind":"Work record","day":"2020-01-01","title":"Old visit","description":"Water","amount":"29"}}');
 perform pg_temp.bridge('suggest','{"key":"f","details":{"kind":"Follow-up","day":"2099-01-02","title":"Call"}}');
 perform pg_temp.bridge('suggest','{"key":"m","details":{"kind":"Message draft","description":"Rain delay"}}');
end $$;
set local role authenticated;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
set local request.jwt.claims='{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}';
do $$ begin assert public.business_request('list','{}')->>'pending'='0';end $$;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"44444444-4444-4444-8444-444444444444"}';
do $$ begin
 begin perform public.assistant_permission_summary();raise exception 'Assistant permission summary';exception when insufficient_privilege then null;end;
 begin perform public.business_request('list','{}');raise exception 'Assistant inbox';exception when insufficient_privilege then null;end;
 begin perform pg_temp.bridge('visits');raise exception 'Direct RPC';exception when insufficient_privilege then null;end;
 begin perform 1 from public.business_inbox;raise exception 'Direct read';exception when insufficient_privilege then null;end;
 begin perform 1 from public.business_permissions;raise exception 'Direct grant';exception when insufficient_privilege then null;end;
end $$;
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}';
do $$ declare a jsonb;
begin
 update public.business_customers set revision=revision+1,phone='021555555';
 for a in select * from jsonb_array_elements(public.business_request('list','{}')->'items') loop
  if a#>>'{details,kind}'='Customer update' then
   begin perform public.business_request('approve',a);raise exception 'Changed';exception when sqlstate 'P1102' then null;end;
   perform public.business_request('reject',a);
  else perform public.business_request('approve',a);end if;
 end loop;
 assert exists(select from public.business_work where invoice_amount=250.50 and documents#>>'{invoice,status}'='Draft' and received_amount is null);
 assert exists(select from public.business_work where title='Fence' and start_time='09:30');
 assert exists(select from public.business_work where completed and agreed_amount=29);
 assert exists(select from public.business_work where entry_type='followup');
 assert public.business_request('list','{}')->>'pending'='0';
 assert jsonb_array_length(public.business_request('list','{"history":true}')->'items')=7;
end $$;
reset role;
delete from auth.sessions where id='33333333-3333-4333-8333-333333333333';
set local role service_role;
do $$ begin
 begin perform pg_temp.bridge('visits');raise exception 'Disconnected';exception when insufficient_privilege then null;end;
end $$;
rollback;
