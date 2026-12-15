begin;
-- Only the authenticated Edge adapters can call these projections.
create function public.receive_property_mail(address uuid,sender text,message_key text,fields jsonb)
returns void language plpgsql security definer set search_path='' as $$
declare p uuid;
begin
 select property_id into strict p from public.property_channels
 where mailbox=address and enabled and lower(sender)=any(senders) for share;
 perform public.queue_property(p,'email',encode(sha256(convert_to(p::text||lower(sender),'UTF8')),'hex'),message_key,fields);
end $$;
revoke all on function public.receive_property_mail(uuid,text,text,jsonb) from public,anon,authenticated;
grant execute on function public.receive_property_mail(uuid,text,text,jsonb) to service_role;

create function public.property_bridge(member uuid,client uuid,session_key uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare p uuid; perms jsonb; response jsonb; x jsonb; q text;
begin
 select ch.property_id,ch.grants->client::text into p,perms
 from public.property_channels ch join public.maintenance_properties mp on ch.property_id=mp.id
 where ch.owner_id=member and mp.is_primary and exists(
  select from auth.sessions s where s.id=session_key and s.user_id=member and s.oauth_client_id=client
  and s.created_at<=(ch.grants->client::text->>'since')::timestamptz
  and (s.not_after is null or s.not_after>now()))
 and exists(select from public.ai_settings where id and ai_enabled)
 and not exists(select from public.ai_member_pauses where user_id=member)
 for share of ch;
 if not found then raise insufficient_privilege; end if;
 if op='properties' and (perms->>'read'='true' or perms->>'submit'='true') then
  return jsonb_build_array(jsonb_build_object('id',p,'name','My Property'));
 end if;
 if (args->>'property')::uuid is distinct from p then raise insufficient_privilege;end if;
 if op='submit' then
  if perms->>'submit' is distinct from 'true' or coalesce(jsonb_array_length(args->'updates'),0) not between 1 and 25 then raise insufficient_privilege;end if;
  response:='[]';
  for x in select jsonb_array_elements(args->'updates') loop
   response:=response||jsonb_build_array(public.queue_property(p,'assistant',client::text,x->>'key',x->'details'));
  end loop;
  return response;
 end if;
 if perms->>'read' is distinct from 'true' then raise insufficient_privilege;end if;
 q:=lower(left(coalesce(args->>'query',''),100));
 if op='summary' then
  return jsonb_build_object('id',p,'assets',(select count(*) from public.property_assets where property_id=p),
   'pending',(select count(*) from public.property_inbox where property_id=p and status='pending'),
   'upcoming',(select count(*) from public.property_maintenance where property_id=p and not completed));
 elsif op='assets' then
  select jsonb_agg(v) into response from (select id,name,area from public.property_assets where property_id=p and strpos(lower(name),q)>0 order by name limit 25) v;
 elsif op='providers' then
  select jsonb_agg(v) into response from (select c.id,c.name,s.preferred_for from public.property_network_contacts c
   left join public.property_suppliers s on c.id=s.contact_id where c.owner_id=member and strpos(lower(c.name),q)>0
   union select distinct pr.id,coalesce(pr.business_name,pr.display_name,pr.full_name),null from public.property_network_providers n join public.profiles_public pr on pr.id=n.provider_id
   where n.owner_id=member and strpos(lower(coalesce(pr.business_name,pr.display_name,pr.full_name)),q)>0 limit 25) v;
 elsif op in ('activities','transactions','inbox','duplicates','reminders') then
  select jsonb_agg(v) into response from (select * from (
   select id,transaction_id,details->>'kind' kind,details->>'title' title,details->>'day' as "day",
    details->>'provider' provider,details->>'asset' asset,details->>'amount' amount,details->>'currency' currency,expense
   from public.property_inbox where property_id=p and op<>'reminders' and
    (case when op='inbox' then status='pending' when op='duplicates' then status in ('pending','accepted') else status='accepted' end)
   union all
   select m.id,null,case when m.completed then 'Work history' else 'Reminder' end,m.details->>'name',m.day::text,m.details->>'who',m.details->>'asset',m.details->>'cost','NZD',null
   from public.property_maintenance m where m.property_id=p and ((op='reminders' and not m.completed) or
   (op in ('activities','duplicates') and m.completed and not exists(select from public.property_inbox i where i.work_id=m.id and i.status='accepted')))
  ) events where strpos(lower(concat_ws(' ',title,provider,asset,kind)),q)>0 and
    (args->>'transaction' is null or transaction_id=(args->>'transaction')::uuid)
   order by day desc nulls last,id limit 25 offset least(10000,greatest(0,(args->>'offset')::int))) v;
 else raise exception 'Unknown projection';end if;
 return coalesce(response,'[]');
end $$;
revoke all on function public.property_bridge(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.property_bridge(uuid,uuid,uuid,text,jsonb) to service_role;
commit;
