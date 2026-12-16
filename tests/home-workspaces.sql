begin;
insert into auth.users(id) values('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
insert into public.profiles(id) select id from auth.users on conflict do nothing;
update public.seasonal_reminder_settings set in_app_enabled=true,max_cards_per_month=3;
insert into public.seasonal_campaigns(slug,title,body,audience,starts_on,ends_on,primary_action,priority,is_active)
values ('test-home','Check services','Check your listing','both',current_date,current_date,'manage_profile',100,true);
set local role authenticated;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
select public.save_property_maintenance(auth.uid(),'create',gen_random_uuid(),0,'2028-12-15',
 '{"name":"Firewood","asset":"Splitter","notes":"secret note","cost":"487.41","reminder":"week"}',null);
do $$ declare summary jsonb; begin
 summary:=public.home_property_summary();
 assert summary->>'assets'='1';
 assert summary#>>'{tasks,0,name}'='Firewood';
 assert summary::text not like '%secret note%' and summary::text not like '%487.41%';
 assert exists(select from public.home_seasonal_campaigns() where title='Check services' and audience='both');
end $$;
set local request.jwt.claim.sub='22222222-2222-4222-8222-222222222222';
do $$ begin
 assert public.home_property_summary()->>'assets'='0';
 assert public.home_property_summary()->'tasks'='[]'::jsonb;
end $$;
set local request.jwt.claim.sub='11111111-1111-4111-8111-111111111111';
set local request.jwt.claims='{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated","client_id":"test-client"}';
do $$ begin
 begin perform public.home_property_summary(); raise exception 'assistant read home';
 exception when insufficient_privilege then null; end;
 begin perform public.home_seasonal_campaigns(); raise exception 'assistant read seasonal feed';
 exception when insufficient_privilege then null; end;
end $$;
rollback;
