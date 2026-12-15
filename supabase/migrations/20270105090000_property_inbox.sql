begin;
create table public.property_channels(
 owner_id uuid primary key references auth.users on delete cascade,
 property_id uuid not null unique,
 foreign key(owner_id,property_id) references public.maintenance_properties(owner_id,id) on delete cascade,
 mailbox uuid unique not null default gen_random_uuid(),
 enabled boolean not null default false,
 senders text[] not null default '{}',
 grants jsonb not null default '{}',
 retention integer not null default 90 check(retention between 1 and 365)
);
create table public.property_inbox(
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null, property_id uuid not null,
 foreign key(owner_id,property_id) references public.maintenance_properties(owner_id,id) on delete cascade,
 source text not null check(source in ('manual','email','assistant','job')),
 origin text not null, source_key text not null check(length(source_key) between 1 and 180),
 unique(property_id,source,origin,source_key),
 status text not null default 'pending' check(status in ('pending','accepted','dismissed','duplicate','linked')),
 details jsonb not null, original jsonb, submitted timestamptz not null default now(),
 reviewed timestamptz, reviewer uuid, transaction_id uuid not null default gen_random_uuid(),
 related uuid, possible_duplicate uuid, work_id uuid, job_id uuid, contact_id uuid, asset_id uuid,
 expense numeric(12,2), revision integer not null default 1
);
create index property_inbox_queue on public.property_inbox(owner_id,status,submitted desc);
create unique index property_one_expense on public.property_inbox(property_id,transaction_id) where expense is not null;
create table public.property_suppliers(
 owner_id uuid not null,property_id uuid not null,contact_id uuid not null,
 foreign key(owner_id,property_id) references public.maintenance_properties(owner_id,id) on delete cascade,
 foreign key(contact_id,owner_id) references public.property_network_contacts(id,owner_id) on delete cascade,
 primary key(property_id,contact_id),
 registered uuid references public.profiles on delete set null,
 preferred_for text, info jsonb not null default '{}'
);
create unique index property_preferred on public.property_suppliers(property_id,lower(preferred_for)) where preferred_for is not null;
alter table public.property_channels enable row level security;
revoke all on public.property_channels from public,anon,authenticated;
grant select on public.property_channels to authenticated;
create policy owner_read on public.property_channels for select to authenticated using(owner_id=(select auth.uid()));
create policy no_assistants on public.property_channels as restrictive for all to public
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());
alter table public.property_inbox enable row level security;
revoke all on public.property_inbox from public,anon,authenticated;
grant select on public.property_inbox to authenticated;
create policy owner_read on public.property_inbox for select to authenticated using(owner_id=(select auth.uid()));
create policy no_assistants on public.property_inbox as restrictive for all to public
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());
alter table public.property_suppliers enable row level security;
revoke all on public.property_suppliers from public,anon,authenticated;
grant select on public.property_suppliers to authenticated;
create policy owner_read on public.property_suppliers for select to authenticated using(owner_id=(select auth.uid()));
create policy no_assistants on public.property_suppliers as restrictive for all to public
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

-- Validate the same allowlist again on edit. No caller-controlled SQL, URLs or actions.
create function public.property_fields(d jsonb) returns jsonb language plpgsql set search_path='' as $$
declare k text; v text;
begin
 if jsonb_typeof(d) is distinct from 'object' or octet_length(d::text)>8000 then raise exception 'Invalid fields'; end if;
 for k,v in select * from jsonb_each_text(d) loop
  if k not in ('title','kind','day','provider','asset','amount','currency','reference','description','email','phone','contact','website','method','account','category','preferred','confidence','quantity','evidence','model','followUp')
   or jsonb_typeof(d->k)<>'string' or length(v)>(case when k='description' then 800 when k='title' then 100 when k='provider' then 80 else 254 end)
  then raise exception 'Invalid field %',k; end if;
  if btrim(v)='' then d:=d-k; else d:=jsonb_set(d,array[k],to_jsonb(btrim(v))); end if;
 end loop;
 if not d ? 'title' or coalesce(d->>'kind','') not in ('Quote requested','Quote received','Order placed','Order confirmed','Delivery scheduled','Delivery completed','Service booked','Maintenance completed','Repair completed','Inspection completed','Purchase','Invoice received','Payment confirmed','Asset installed','Asset replaced','General activity','Provider','Provider update','Expense','Reminder','Asset update') then raise exception 'Choose a title and activity'; end if;
 if d ? 'amount' and (d->>'amount' !~ '^[0-9]{1,10}([.][0-9]{1,2})?$' or coalesce(d->>'currency','') !~ '^[A-Z]{3}$') then raise exception 'Check cost and currency'; end if;
 foreach k in array array['day','followUp'] loop
  if d ? k and (d->>k !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or (d->>k)::date < date '1900-01-01') then raise exception 'Check date';end if;
 end loop;
 return d;
end $$;
revoke all on function public.property_fields(jsonb) from public,anon,authenticated;

create function public.queue_property(p uuid,src text,actor text,key text,d jsonb,j uuid default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare u uuid; r uuid; dup uuid; rel uuid; contact uuid; asset uuid;
begin
 select owner_id into strict u from public.maintenance_properties where id=p and is_primary for update;
 select id into r from public.property_inbox where property_id=p and source=src and origin=actor and source_key=key;
 if found then return r; end if;
 if src in ('email','assistant') and (select count(*) from public.property_inbox where property_id=p and submitted>now()-interval '1 hour')>=150 then raise exception 'Try later';end if;
 d:=public.property_fields(d);
 select (array_agg(id))[1] into contact from public.property_network_contacts where owner_id=u and lower(name)=lower(d->>'provider') having count(*)=1;
 select (array_agg(id))[1] into asset from public.property_assets where property_id=p and lower(name)=lower(d->>'asset') having count(*)=1;
 select id into rel from public.property_inbox where property_id=p and status in ('accepted','pending')
  and lower(details->>'reference')=lower(d->>'reference') and lower(details->>'provider')=lower(d->>'provider')
  order by submitted,id limit 1;
 select id into dup from public.property_inbox where property_id=p and status in ('accepted','pending')
  and details->>'kind'=d->>'kind' and ((lower(details->>'reference')=lower(d->>'reference') and lower(details->>'provider')=lower(d->>'provider')) or
    (details->>'day' is not distinct from d->>'day' and
     (lower(details->>'title')=lower(d->>'title') or
      (lower(details->>'provider')=lower(d->>'provider') and
       (details->>'amount'=d->>'amount' or lower(details->>'asset')=lower(d->>'asset'))))))
  order by submitted,id limit 1;
 insert into public.property_inbox(owner_id,property_id,source,origin,source_key,details,original,related,possible_duplicate,job_id,contact_id,asset_id)
 values(u,p,src,actor,key,d,d,rel,dup,j,contact,asset) returning id into r;
 if src in ('email','assistant','job') and not exists(select from public.notifications where user_id=u and type='property_inbox' and not read and created_at>now()-interval '1 hour') then
 insert into public.notifications(user_id,type,title,body,data) values(u,'property_inbox','My Property','You have updates to review in Property Inbox.',jsonb_build_object('screen','MyProperty'));
 end if;
 return r;
end $$;
revoke all on function public.queue_property(uuid,text,text,text,jsonb,uuid) from public,anon,authenticated;

create function public.review_property(items jsonb) returns void language plpgsql security definer set search_path='' as $$
declare
 u uuid; p uuid; x jsonb; r public.property_inbox; t public.property_inbox; d jsonb; a text; k text; w uuid; c uuid; s uuid; reg uuid; cost numeric; link uuid; src text;
begin
 perform public.refuse_assistant_token();
 u:=auth.uid();
 select id into strict p from public.maintenance_properties where owner_id=u and is_primary for update;
 if jsonb_array_length(items) not between 1 and 25 then raise exception 'Select up to 25'; end if;
 for x in select jsonb_array_elements(items) loop
  select * into strict r from public.property_inbox where property_id=p and status='pending' and id=(x->>'id')::uuid and revision=(x->>'revision')::int for update;
  a:=x->>'action';
  if coalesce(a,'') not in ('accepted','dismissed','linked','duplicate') then raise exception 'Choose an action';end if;
  d:=r.details; w:=null; cost:=null; link:=null; c:=r.contact_id; s:=r.asset_id;
  if a in ('linked','duplicate') and x ? 'work' then
   select id into strict w from public.property_maintenance where property_id=p and completed and id=(x->>'work')::uuid;
  elsif a in ('linked','duplicate') or (a='accepted' and x ? 'related') then
   select * into strict t from public.property_inbox where id=(x->>'related')::uuid and property_id=p and status='accepted';
   r.transaction_id:=t.transaction_id; link:=t.id;
  end if;
  if a='accepted' then
   if (r.possible_duplicate is not null or r.related is not null) and link is null and x->>'separate' is distinct from 'true' then raise exception 'Review possible match';end if;
   d:=public.property_fields(coalesce(x->'details',r.details)); k:=d->>'kind';
   if k not in ('Provider','Provider update','Asset update') and not d ? 'day' then raise exception 'Confirm the date';end if;
   select (array_agg(id))[1] into c from public.property_network_contacts where owner_id=u and lower(name)=lower(d->>'provider') having count(*)=1;
   select (array_agg(id))[1] into s from public.property_assets where property_id=p and lower(name)=lower(d->>'asset') having count(*)=1;
   if k in ('Provider','Provider update') then
    if not d ? 'provider' then raise exception 'Enter a provider';end if;
    if k='Provider' then
     if exists(select from public.property_network_contacts where owner_id=u and lower(name)=lower(d->>'provider')) then raise exception 'Provider already saved';end if;
     insert into public.property_network_contacts(owner_id,name,email,phone,note) values(u,d->>'provider',lower(d->>'email'),d->>'phone',left(d->>'description',200)) returning id into c;
    else
     if c is null then raise exception 'Choose an existing unique provider';end if;
     update public.property_network_contacts set email=coalesce(lower(d->>'email'),email),phone=coalesce(d->>'phone',phone),note=coalesce(left(d->>'description',200),note) where owner_id=u and id=c;
    end if;
    reg:=(x->>'registered')::uuid;
    if reg is not null and (reg=u or not exists(select from public.profiles_public where id=reg)) then raise exception 'Invalid profile';end if;
    if d ? 'preferred' then
     update public.property_suppliers set preferred_for=null where property_id=p and lower(preferred_for)=lower(d->>'preferred');
    end if;
    insert into public.property_suppliers as ps(owner_id,property_id,contact_id,registered,preferred_for,info)
     values(u,p,c,reg,d->>'preferred',d-'email'-'phone'-'description')
    on conflict(property_id,contact_id) do update set registered=coalesce(excluded.registered,ps.registered),
     preferred_for=coalesce(excluded.preferred_for,ps.preferred_for),info=ps.info||excluded.info;
   elsif k='Asset update' then
    if s is null or not d ? 'model' then raise exception 'Check asset and model';end if;
    update public.property_assets set model=d->>'model',revision=revision+1 where id=s and property_id=p;
   elsif k in ('Invoice received','Expense','Purchase') and d ? 'amount' then
    -- A purchase followed by its invoice is two events, one cost.
    if not exists(select from public.property_inbox where property_id=p and transaction_id=r.transaction_id and expense is not null) then
     cost:=(d->>'amount')::numeric;
    elsif exists(select from public.property_inbox where property_id=p and transaction_id=r.transaction_id and expense is not null
      and (expense<>(d->>'amount')::numeric or details->>'currency'<>d->>'currency')) then
     raise exception 'This transaction already has a different expense. Check the amount before linking.';
    end if;
   elsif k in ('Maintenance completed','Inspection completed','Repair completed','Reminder') then
    w:=gen_random_uuid();
    src:=case when r.job_id is null then 'inbox:'||r.id else 'record:job:'||r.job_id end;
    perform public.save_property_maintenance(u,case when k='Reminder' then 'create' else 'log' end,w,0,(d->>'day')::date,
     jsonb_strip_nulls(jsonb_build_object('source',src,'name',d->>'title','who',coalesce(d->>'provider','To arrange'),
     'asset',coalesce(d->>'asset',''),'savedAssetId',s,'contact',c,'area','','notes','','description',coalesce(d->>'description',''),
     'followUp',d->>'followUp','cost',case when d->>'currency'='NZD' then coalesce(d->>'amount','') else '' end,
     'repeat','once','timing','exact','basis','done','reminder','week')),null);
   end if;
  end if;
  update public.property_inbox set status=a,reviewer=u,reviewed=now(),details=d,transaction_id=r.transaction_id,related=link,
   contact_id=c,asset_id=s,expense=cost,work_id=w,revision=revision+1 where id=r.id;
 end loop;
end $$;
revoke all on function public.review_property(jsonb) from public,anon,authenticated;
grant execute on function public.review_property(jsonb) to authenticated;

create function public.property_request(op text,args jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 u uuid; p uuid; result jsonb; client text; q text;
begin
 perform public.refuse_assistant_token();
 u:=auth.uid();
 if u is null then raise insufficient_privilege;end if;
 insert into public.maintenance_properties(owner_id) values(u) on conflict do nothing;
 select id into strict p from public.maintenance_properties where owner_id=u and is_primary;
 insert into public.property_channels(owner_id,property_id) values(u,p) on conflict do nothing;
 if op='manual' then
  return to_jsonb(public.queue_property(p,'manual',u::text,args->>'key',args->'details'));
 elsif op='mail' then
  if length(args::text)>3000 or jsonb_array_length(args->'senders')>10 or exists(select from jsonb_array_elements_text(args->'senders') a where a !~ '^[^@,[:space:]]+@[^@,[:space:]]+[.][^@,[:space:]]+$') then raise exception 'Check sender addresses';end if;
  update public.property_channels set enabled=(args->>'enabled')::boolean,senders=array(select lower(value) from jsonb_array_elements_text(args->'senders')),
    retention=(args->>'retention')::int,mailbox=case when args->>'rotate'='true' then gen_random_uuid() else mailbox end where property_id=p;
 elsif op='grant' then
  client:=(args->>'client')::uuid::text;
  update public.property_channels set grants=case when args->>'read'='true' or args->>'submit'='true' then
   jsonb_set(grants,array[client],jsonb_build_object('read',args->>'read'='true','submit',args->>'submit'='true','since',clock_timestamp())) else grants-client end where property_id=p;
 elsif op='purge' then
  update public.property_inbox set original=null,details='{}',contact_id=null,asset_id=null
   where property_id=p and status in ('dismissed','duplicate','linked') and original is not null
   and (case when args ? 'id' then id=(args->>'id')::uuid else reviewed<now()-make_interval(days=>coalesce((select retention from public.property_channels where property_id=p),90)) end);
 elsif op='suppliers' then
  select jsonb_agg(v) into result from (
   select c.name as provider,c.email,c.phone,c.note as description,s.preferred_for as preferred,
    s.info->>'contact' as contact,s.info->>'category' as category,s.info->>'website' as website,
    s.info->>'account' as account,s.info->>'method' as method,s.info->>'asset' as asset,
    coalesce(pr.business_name,pr.display_name,pr.full_name) as registered
   from public.property_network_contacts c left join public.property_suppliers s on s.contact_id=c.id
   left join public.profiles_public pr on pr.id=s.registered
   where c.owner_id=u order by c.name
  ) v;
  return coalesce(jsonb_strip_nulls(result),'[]');
 elsif op='profiles' then
  q:=lower(btrim(args->>'name'));
  select jsonb_agg(v) into result from (select id,full_name,business_name,region from public.profiles_public where id<>u and length(q)>1 and q in (lower(full_name),lower(business_name),lower(display_name)) limit 8) v;
  return coalesce(result,'[]');
 elsif op<>'settings' then raise exception 'Unknown request';
 end if;
 select to_jsonb(ch) into result from public.property_channels ch where property_id=p;
 return result;
end $$;
revoke all on function public.property_request(text,jsonb) from public,anon,authenticated;
grant execute on function public.property_request(text,jsonb) to authenticated;

-- Never block job completion if the optional suggestion fails.
create function public.inbox_job() returns trigger language plpgsql security definer set search_path='' as $$
declare p uuid; supplier text;
begin
 if new.status='completed' and old.status is distinct from new.status and new.requester_id is not null then
  insert into public.maintenance_properties(owner_id) values(new.requester_id) on conflict do nothing;
  select id into strict p from public.maintenance_properties where owner_id=new.requester_id and is_primary;
  select left(coalesce(pr.business_name,pr.full_name),80) into supplier from public.bids b join public.profiles pr on pr.id=b.provider_id where b.job_id=new.id and b.status='accepted' limit 1;
  perform public.queue_property(p,'job','jobs',new.id::text,jsonb_strip_nulls(jsonb_build_object('title',left(new.title,100),'kind','Maintenance completed','day',(now() at time zone 'Pacific/Auckland')::date,'provider',supplier)),new.id);
 end if;
 return new;
exception when others then raise warning 'Property suggestion skipped (%)',sqlstate;return new;
end $$;
revoke all on function public.inbox_job() from public,anon,authenticated;
create trigger property_completed after update of status on public.jobs for each row execute function public.inbox_job();

-- Members can still save work from Jobs instead of opening the inbox.
create function public.inbox_existing_work() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.completed and new.details->>'source' like 'record:job:%' and not public.is_assistant_token() then
  update public.property_inbox set work_id=new.id,status='linked',reviewer=new.owner_id,reviewed=now(),revision=revision+1
   where property_id=new.property_id and owner_id=new.owner_id and status='pending'
    and source='job' and 'record:job:'||job_id::text=new.details->>'source';
 end if;
 return new;
end $$;
revoke all on function public.inbox_existing_work() from public,anon,authenticated;
create trigger property_job_history after insert on public.property_maintenance for each row execute function public.inbox_existing_work();
commit;
