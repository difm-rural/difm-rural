-- Do not create property/business settings on Home or expose inbox text.
create function public.assistant_activity(include_recent boolean default false) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid; recent jsonb; calls jsonb;
begin
 perform public.refuse_assistant_token();
 u:=auth.uid();
 if u is null then raise insufficient_privilege; end if;
 if include_recent then
  -- Only the member's own tool names, outcomes and times. No arguments or results.
  select jsonb_agg(t order by t.created_at desc) into calls from (
    select client_id,tool,status,created_at from public.ai_tool_calls
    where user_id=u order by created_at desc limit 10
  ) t;
  select jsonb_agg(r order by r.at_time desc) into recent from (
   (select 'Property' as scope, origin as client, status, coalesce(reviewed,submitted) as at_time
    from public.property_inbox where owner_id=u and source='assistant'
    order by coalesce(reviewed,submitted) desc limit 10)
   union all
   (select 'Business',client_id::text,status,coalesce(reviewed,created)
    from public.business_inbox where owner_id=u
    order by coalesce(reviewed,created) desc limit 10)
   order by at_time desc limit 10
  ) r;
 end if;
 return jsonb_build_object('owner',u,'calls',coalesce(calls,'[]'),'recent',coalesce(recent,'[]'),
  'property',(select count(*) from public.property_inbox where owner_id=u and source='assistant' and status='pending'),
  'business',(select count(*) from public.business_inbox where owner_id=u and status='Pending'));
end $$;
revoke all on function public.assistant_activity(boolean) from public,anon;
grant execute on function public.assistant_activity(boolean) to authenticated;

-- Keep the submitted details for idempotent connector retries. Only the member
-- can approve edits, in the same transaction as the existing guarded approval.
alter table public.business_inbox add column approved_details jsonb;
create function public.review_business_suggestion(op text,args jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid; original jsonb; payload jsonb; result jsonb; target_id uuid;
 k text; today date;
begin
 perform public.refuse_assistant_token();
 u:=auth.uid();
 if u is null or u is distinct from (args->>'owner')::uuid then raise insufficient_privilege; end if;
 if op='list' and args->>'history'='true' then
   result:=public.business_request('list',args);
   return jsonb_set(result,'{items}',coalesce((
    select jsonb_agg(case when b.approved_details is null then i else
     i||jsonb_build_object('original',i->'details','details',b.approved_details) end order by n)
    from jsonb_array_elements(result->'items') with ordinality as t(i,n)
    join public.business_inbox b on b.owner_id=u and b.id=(i->>'id')::uuid
   ),'[]'));
 end if;
 if op is distinct from 'approve' then raise invalid_parameter_value; end if;
 target_id:=(args->>'id')::uuid;
 select details into strict original from public.business_inbox
  where id=target_id and owner_id=u and status='Pending' for update;
 payload:=args->'details';
 if jsonb_typeof(payload) is distinct from 'object' or length(payload::text)>4000
    or not payload ?& array(select jsonb_object_keys(original))
    or exists (select from jsonb_object_keys(payload) as fields(field) where not original?field
       or (field not in ('title','name','phone','email','area','day','time','description','amount') and payload->field<>original->field))
 then raise invalid_parameter_value;end if;
 k:=original->>'kind'; today:=(now() at time zone 'Pacific/Auckland')::date;
  if exists(select from jsonb_each(payload) a where jsonb_typeof(a.value)<>'string'
   or length(trim(payload->>a.key))=0 or (payload->>a.key) ~ '[[:cntrl:]]'
   or length(payload->>a.key)>case a.key when 'title' then 120 when 'name' then 100 when 'phone' then 40
    when 'email' then 254 when 'area' then 100 when 'description' then 800 when 'evidence' then 254 else 40 end
   or not (a.key in ('kind','evidence') or a.key=any(case
    when k in ('Customer','Customer update') then array['name','phone','email','customer']
    when k='Invoice draft' then array['work','amount']
    when k='Message draft' then array['description','customer']
    when k='Work record' then array['day','title','customer','area','description','amount']
    else array['day','title','time','customer','area'] end))) then raise invalid_parameter_value;end if;
  if (k='Customer' and (not payload?'name' or payload?'customer'))
   or (k='Customer update' and (not payload?'customer' or not payload ?| array['name','phone','email']))
   or (k='Message draft' and not payload?'description')
   or (k='Invoice draft' and not payload ?& array['work','amount'])
   or (k in ('Appointment','Work record','Follow-up') and not payload ?& array['title','day'])
   or (payload?'day' and ((payload->>'day') !~ '^\d{4}-\d{2}-\d{2}$' or (payload->>'day')::date not between '1900-01-01' and '9900-12-31'
     or (k='Work record' and (payload->>'day')::date>today) or (k<>'Work record' and (payload->>'day')::date<today)))
   or (payload?'time' and (payload->>'time') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
   or (payload?'amount' and ((payload->>'amount') !~ '^[0-9]{1,8}(\.[0-9]{1,2})?$' or (payload->>'amount')::numeric<=0 or (payload->>'amount')::numeric>10000000))
   or (payload?'email' and (payload->>'email') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$')
   or (payload?'phone' and (payload->>'phone') !~ '^[+0-9 ()-]+$') then raise invalid_parameter_value;end if;
 update public.business_inbox set details=payload where id=target_id and owner_id=u;
 result:=public.business_request('approve',args);
 update public.business_inbox set details=original,approved_details=payload where id=target_id and owner_id=u;
 return result;
end $$;
revoke all on function public.review_business_suggestion(text,jsonb) from public,anon;
grant execute on function public.review_business_suggestion(text,jsonb) to authenticated;
