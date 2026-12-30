-- Disposable database. Simulate a saved search followed by a second alert
-- when the provider renews availability, with the job's pin hidden throughout.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  peter uuid := gen_random_uuid();
  work uuid := gen_random_uuid();
  interest uuid := gen_random_uuid();
  summary record;
begin
  insert into auth.users(id) values (owner_id),(peter);
  insert into public.profiles(id) values (owner_id),(peter) on conflict do nothing;
  update public.profiles set latitude=-36.5, longitude=174.6, skills=array['Fence repairs']
    where id=peter;
  insert into public.user_preferences(user_id,opportunity_radius_km)
    values(peter,50) on conflict(user_id) do update set opportunity_radius_km=50;
  perform set_config('request.jwt.claim.sub',peter::text,true);
  insert into public.jobs(id,requester_id,title,description,category,visibility,hide_exact_location,latitude,longitude)
    values(work,owner_id,'Paint gates','Paint the gates','Fencing & Gates','public',true,-36.501,174.6);
  assert not exists(select from public.provider_area_job_ids('new') id where id=work);
  insert into public.saved_interests(id,user_id,name,kind,filter_key,latitude,longitude,radius_km)
    values(interest,peter,'Local','saved_search','local',-36.500001,174.6,50);
  insert into public.saved_interest_matches(saved_interest_id,user_id,job_id)
    values(interest,peter,work) on conflict do nothing;
  select * into summary from public.provider_area_summary();
  assert summary.new_nearby=1 and summary.need_offer=1 and summary.offered=0 and not summary.radius_widened,
    'A local saved match should count without an opportunity';
  assert exists(select from public.provider_area_job_ids('new') id where id=work);
  assert exists(select from public.provider_area_job_ids('need_offer') id where id=work);
  insert into public.opportunity_matches(provider_id,job_id,score,distance_km)
    values(peter,work,70,1) on conflict do nothing;
  select * into summary from public.provider_area_summary();
  assert summary.new_nearby=1 and summary.need_offer=1, 'Two matches still represent one job';
  delete from public.saved_interest_matches where user_id=peter;
  assert (select new_nearby=1 from public.provider_area_summary()), 'Opportunity alone qualifies';
  delete from public.opportunity_matches where provider_id=peter;
  update public.saved_interests set latitude=-41 where id=interest;
  insert into public.saved_interest_matches(saved_interest_id,user_id,job_id) values(interest,peter,work);
  assert (select new_nearby=0 from public.provider_area_summary()), 'Distant saved search';
  update public.saved_interests set radius_km=null where id=interest;
  assert (select new_nearby=0 from public.provider_area_summary()), 'Nationwide saved search';
  insert into public.bids(job_id,provider_id,amount,pricing_type) values(work,peter,100,'fixed');
  assert (select offered=1 and new_nearby=0 and need_offer=0 from public.provider_area_summary()),
    'Hidden offer history remains available without a local match';
  insert into public.opportunity_matches(provider_id,job_id,score,distance_km)
    values(peter,work,70,1) on conflict do nothing;
  assert (select offered=1 and new_nearby=1 and need_offer=0 from public.provider_area_summary()),
    'Active offer removes only the need to offer';
end $$;
rollback;
