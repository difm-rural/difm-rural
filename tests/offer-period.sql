begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  provider uuid := gen_random_uuid();
  work uuid := gen_random_uuid();
  bid uuid := gen_random_uuid();
  details jsonb := '{"amount":100,"line_items":[{"amount":100,"label":"Work"}],"pricing_type":"fixed","available_period":"Midday"}';
begin
  insert into auth.users(id) values (owner_id),(provider);
  insert into public.profiles(id) values (owner_id),(provider) on conflict do nothing;
  insert into public.jobs(id,requester_id,title,description,category)
    values(work,owner_id,'Paint gates','Prep and paint','Fencing & Gates');
  perform set_config('request.jwt.claim.sub',provider::text,true);
  insert into public.bids(id,job_id,provider_id,amount,pricing_type,available_period,line_items)
    values(bid,work,provider,100,'fixed','Morning',details->'line_items');
  perform public.update_pending_job_offer_details(bid,details);
  assert (select available_period='Midday' and available_time is null and edited_at is not null from public.bids where id=bid);
  begin
    update public.bids set available_period='Late' where id=bid;
    assert false,'Invalid period accepted';
  exception when check_violation then null; end;
  begin
    update public.bids set available_from='2099-02-03',available_time='09:00' where id=bid;
    assert false,'Ambiguous period accepted';
  exception when check_violation then null; end;
  perform public.update_pending_job_offer_details(bid,details||'{"available_period":null,"available_from":"2099-02-03","available_time":"09:15"}'::jsonb);
  assert (select available_period is null and available_time='09:15'::time from public.bids where id=bid);
  update public.bids set available_period='Afternoon',available_time=null where id=bid;
  assert (select available_period='Afternoon' from public.bids where id=bid);
end $$;
rollback;
