begin;
-- Permissions are specific to an OAuth session. Reconnecting requires a fresh grant.
create table public.business_permissions(
 owner_id uuid not null references auth.users on delete cascade,
 client_id uuid not null,
 session_id uuid not null,
 can_read boolean not null default false,
 can_suggest boolean not null default false,
 primary key(owner_id,client_id,session_id)
);
create table public.business_inbox(
 owner_id uuid not null references auth.users on delete cascade,
 id uuid primary key default gen_random_uuid(),
 client_id uuid not null,
 event_key text not null check(length(trim(event_key)) between 1 and 120),
 details jsonb not null,
 target text,
 target_revision integer,
 created timestamptz not null default now(),
 status text not null default 'Pending' check(status in ('Pending','Approved','Rejected')),
 reviewed timestamptz,
 unique(owner_id,client_id,event_key)
);
create index business_inbox_owner on public.business_inbox(owner_id,status,created);
do $$ declare t text;
begin
 foreach t in array array['business_permissions','business_inbox'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('create policy no_assistants on public.%I as restrictive for all using(not public.is_assistant_token()) with check(not public.is_assistant_token())',t);
 end loop;
end $$;

-- Only the authenticated Edge adapter supplies identity, never the tool arguments.
create function public.business_bridge(member uuid,client uuid,session_key uuid,op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 access_row public.business_permissions%rowtype;
 result jsonb; payload jsonb; k text; label text; rev integer; prior public.business_inbox%rowtype;
 n integer; today date:=(now() at time zone 'Pacific/Auckland')::date;
begin
 select p.* into access_row from public.business_permissions p
 join auth.sessions s on s.id=p.session_id and s.user_id=p.owner_id and s.oauth_client_id=p.client_id
 where p.owner_id=member and p.client_id=client and p.session_id=session_key and (s.not_after is null or s.not_after>now())
 and exists(select from public.ai_settings where id and ai_enabled)
 and not exists(select from public.ai_member_pauses where user_id=member) for share of p;
 if not found then raise insufficient_privilege; end if;
 if op='suggest' then
  if not access_row.can_suggest then raise insufficient_privilege; end if;
  payload:=args->'details';
  k:=payload->>'kind';
  if k is null or k not in ('Appointment','Work record','Follow-up','Customer','Customer update','Invoice draft','Message draft')
   or jsonb_typeof(args->'key') is distinct from 'string' or length(trim(args->>'key')) not between 1 and 120
   or jsonb_typeof(payload)<>'object' or length(payload::text)>4000 then raise invalid_parameter_value;end if;
  perform pg_advisory_xact_lock(hashtextextended('business-inbox:'||member::text,0));
  select * into prior from public.business_inbox where owner_id=member and client_id=client and event_key=args->>'key';
  if found then
   if prior.details<>payload then raise unique_violation;end if;
   return jsonb_build_object('id',prior.id,'submitted',true);
  end if;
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
  if (payload?'customer' or payload?'work') and not access_row.can_read then raise insufficient_privilege;end if;
  if payload?'customer' then
   select name,revision into strict label,rev from public.business_customers where owner_id=member and id=(payload->>'customer')::uuid;
  elsif payload?'work' then
   select w.title||' · '||coalesce(c.name,'')||' · '||coalesce(w.work_date,w.day)::text,w.revision into strict label,rev
   from public.business_work w left join public.business_customers c on c.owner_id=w.owner_id and c.id=w.customer_id
   where w.owner_id=member and w.id=(payload->>'work')::uuid and w.completed and w.entry_type='work'
    and w.source_job_id is null and w.connection_id is null and w.invoice_amount is null and coalesce(w.work_date,w.day) is not null;
  end if;
  insert into public.business_inbox(owner_id,client_id,event_key,details,target,target_revision)
   values(member,client,args->>'key',payload,label,rev) returning id into prior.id;
  return jsonb_build_object('id',prior.id,'submitted',true);
 end if;
 if not access_row.can_read then raise insufficient_privilege;end if;
 n:=coalesce((args->>'offset')::integer,0);
 if n not between 0 and 10000 then raise invalid_parameter_value;end if;
 if op='customers' then
  select jsonb_agg(x) into result from (
   select c.id,c.name,(select max(coalesce(w.work_date,w.day)) from public.business_work w where w.owner_id=member
    and w.customer_id=c.id and w.completed and w.entry_type='work') last_visit
   from public.business_customers c where c.owner_id=member order by c.id limit 25 offset n) x;
 elsif op='visits' then
  select jsonb_agg(x) into result from (
   select w.id,w.title,c.name customer,w.customer_id,w.work_area area,w.day,w.week_of,w.start_time,w.work_date,w.completed,w.agreed_amount,
    (w.invoice_amount is not null) has_invoice
   from public.business_work w left join public.business_customers c on c.owner_id=w.owner_id and c.id=w.customer_id
   where w.owner_id=member and w.entry_type='work' and w.source_job_id is null and w.connection_id is null
    and not coalesce(w.documents->>'standalone'='true',false)
   order by coalesce(w.work_date,w.day,w.week_of) desc nulls last,w.id limit 25 offset n) x;
 elsif op='equipment' then
  select jsonb_agg(x) into result from (select name,due_date,unavailable_until from public.business_equipment
   where owner_id=member order by id limit 25 offset n) x;
 else raise invalid_parameter_value;end if;
 return jsonb_build_object('today',today,'items',coalesce(result,'[]'::jsonb));
end $$;
revoke all on function public.business_bridge(uuid,uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.business_bridge(uuid,uuid,uuid,text,jsonb) to service_role;

create function public.business_request(op text,args jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid:=auth.uid(); c uuid; item record; d jsonb; k text; result jsonb;
 today date;
begin
 perform public.refuse_assistant_token();
 today:=(now() at time zone 'Pacific/Auckland')::date;
 if u is null or (args?'owner' and (args->>'owner')::uuid is distinct from u) then raise insufficient_privilege;end if;
 if op='access' then
  c:=(args->>'client')::uuid;
  perform pg_advisory_xact_lock(hashtextextended('business-permissions:'||u::text,0));
  if args?'previous' and coalesce((select jsonb_build_object('read',p.can_read,'suggest',p.can_suggest)
    from public.business_permissions p join auth.sessions s on s.id=p.session_id
    where p.owner_id=u and p.client_id=c and (s.not_after is null or s.not_after>now()) limit 1),
    '{"read":false,"suggest":false}'::jsonb) is distinct from args->'previous' then
    raise exception 'Refresh permissions' using errcode='P1103';
  end if;
  delete from public.business_permissions where owner_id=u and client_id=c;
  if args->>'read'='true' or args->>'suggest'='true' then
   insert into public.business_permissions(owner_id,client_id,session_id,can_read,can_suggest)
    select u,c,id,coalesce(args->>'read'='true',false),coalesce(args->>'suggest'='true',false)
    from auth.sessions where user_id=u and oauth_client_id=c and (not_after is null or not_after>now());
   if not found then raise exception 'Reconnect first' using errcode='P1101';end if;
  end if;
 elsif op in ('approve','reject') then
  select * into strict item from public.business_inbox where owner_id=u and id=(args->>'id')::uuid and status='Pending' for update;
  d:=item.details;k:=d->>'kind';
  if op='approve' then
   if d?'customer' then
    perform 1 from public.business_customers where owner_id=u and id=(d->>'customer')::uuid and revision=item.target_revision for update;
    if not found then raise exception 'Customer changed' using errcode='P1102';end if;
   end if;
   if k='Customer' then
    insert into public.business_customers(owner_id,name,phone,email) values(u,d->>'name',coalesce(d->>'phone',''),coalesce(d->>'email',''));
   elsif k='Customer update' then
    update public.business_customers set name=coalesce(d->>'name',name),email=coalesce(d->>'email',email),
     phone=coalesce(d->>'phone',phone),revision=revision+1 where owner_id=u and id=(d->>'customer')::uuid;
   elsif k='Invoice draft' then
    perform 1 from public.business_work w left join public.business_customers b on b.owner_id=w.owner_id and b.id=w.customer_id
     where w.owner_id=u and w.id=(d->>'work')::uuid
      and item.target=w.title||' · '||coalesce(b.name,'')||' · '||coalesce(w.work_date,w.day)::text for update of w;
    if not found then raise exception 'Work changed' using errcode='P1102';end if;
    update public.business_work set invoice_amount=(d->>'amount')::numeric,invoice_date=today,invoice_due=today+14,
     documents=coalesce(documents,'{}')||jsonb_build_object('invoice',jsonb_build_object('status','Draft','base',d->>'amount',
      'lines','[]'::jsonb,'gst','No GST','contact','','logo','','valid','')),revision=revision+1
     where owner_id=u and id=(d->>'work')::uuid and revision=item.target_revision and completed and invoice_amount is null
      and entry_type='work' and source_job_id is null and connection_id is null;
    if not found then raise exception 'Work changed' using errcode='P1102';end if;
   elsif k in ('Appointment','Work record','Follow-up') then
    if k<>'Work record' and (d->>'day')::date<today then raise exception 'Past date' using errcode='P1102';end if;
    insert into public.business_work(owner_id,customer_id,title,day,start_time,work_area,entry_type,completed,work_done,work_date,agreed_amount)
     values(u,(d->>'customer')::uuid,d->>'title',(d->>'day')::date,(d->>'time')::time,coalesce(d->>'area',''),
      case when k='Follow-up' then 'followup' else 'work' end,k='Work record',d->>'description',
      case when k='Work record' then (d->>'day')::date end,(d->>'amount')::numeric);
   end if;
  end if;
  update public.business_inbox set status=case when op='approve' then 'Approved' else 'Rejected' end,reviewed=now() where id=item.id;
 elsif op is distinct from 'list' then raise invalid_parameter_value;end if;
 select jsonb_build_object(
  'owner',u,'grants',coalesce((select jsonb_object_agg(p.client_id,jsonb_build_object('read',p.can_read,'suggest',p.can_suggest))
   from public.business_permissions p join auth.sessions s on p.session_id=s.id where p.owner_id=u and (s.not_after is null or s.not_after>now())),'{}'),
  'pending',(select count(*) from public.business_inbox where owner_id=u and status='Pending'),
  'items',coalesce((select jsonb_agg(x) from (select id,client_id,target,details,status,created,reviewed from public.business_inbox
    where owner_id=u and (status='Pending') is distinct from (args->>'history' is not distinct from 'true')
    order by coalesce(reviewed,created) desc,id limit 25 offset greatest(0,least(coalesce((args->>'offset')::integer,0),10000))) x),'[]')
 ) into result;
 return result;
end $$;
revoke all on function public.business_request(text,jsonb) from public,anon;
grant execute on function public.business_request(text,jsonb) to authenticated;
commit;
