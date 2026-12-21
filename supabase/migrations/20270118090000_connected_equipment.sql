begin;
alter table public.property_assets add unique(owner_id,id);
alter table public.business_equipment
 add column asset_id uuid,
 add column unavailable_until date,
 add foreign key(owner_id,asset_id) references public.property_assets(owner_id,id),
 add unique(owner_id,asset_id);
-- Link changes require an explicit choice and a matching revision.
revoke insert,update on public.business_equipment from authenticated;
grant insert(owner_id,id,name,reference,due_date,notes,revision,unavailable_until),
 update(name,reference,due_date,notes,revision,unavailable_until) on public.business_equipment to authenticated;
alter table public.business_work add column machine_use jsonb
 check(machine_use is null or (jsonb_typeof(machine_use)='object' and octet_length(machine_use::text)<512));

create table public.equipment_log (
 owner_id uuid not null references auth.users on delete cascade,
 id uuid not null default gen_random_uuid(),
 machine_id uuid not null,
 asset_id uuid,
 work_id uuid,
 day date not null check(day >= date '1900-01-01'),
 side text not null check(side in ('Business','Property')),
 category text not null check(category in ('Usage','Fuel','Repair','Service','Other')),
 hours numeric(8,2) check(hours>0),
 meter numeric(10,2) check(meter>=0),
 cost numeric(12,2) check(cost>0),
 check(hours is not null or meter is not null or cost is not null),
 check(side='Business' or asset_id is not null),
 primary key(owner_id,id),
 unique(owner_id,work_id),
 foreign key(owner_id,machine_id) references public.business_equipment(owner_id,id)
);
create index equipment_log_dates on public.equipment_log(owner_id,machine_id,day);
alter table public.equipment_log enable row level security;
revoke all on public.equipment_log from public,anon,authenticated;
grant select on public.equipment_log to authenticated;
create policy member_only on public.equipment_log for select to authenticated using(owner_id=auth.uid());
create policy no_assistants on public.equipment_log as restrictive for all
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

create function public.link_business_equipment(p_machine uuid,p_revision integer,p_asset uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); result uuid; label text; model_name text;
begin
 perform public.refuse_assistant_token();
 if actor is null then raise exception 'Sign in' using errcode='42501'; end if;
 if p_asset is not null then
  select a.name,a.model into label,model_name from public.property_assets a
   join public.maintenance_properties p on p.owner_id=a.owner_id and p.id=a.property_id
   where a.id=p_asset and a.owner_id=actor and p.is_primary for key share of a;
  if not found then raise exception 'Unknown asset' using errcode='42501'; end if;
 end if;
 if p_machine is null and p_asset is not null and p_revision=0 then
  insert into public.business_equipment(owner_id,name,reference,asset_id)
   values(actor,left(label,100),model_name,p_asset) returning id into result;
 else
  update public.business_equipment set asset_id=p_asset,revision=revision+1
   where owner_id=actor and id=p_machine and revision=p_revision
    and ((p_asset is null)<>(asset_id is null)) returning id into result;
  if not found then raise exception 'Refresh equipment' using errcode='40001'; end if;
 end if;
 return result;
end $$;
revoke all on function public.link_business_equipment(uuid,integer,uuid) from public,anon;
grant execute on function public.link_business_equipment(uuid,integer,uuid) to authenticated;

-- Only an explicitly recorded meter reading advances active meter reminders.
-- Keep earlier readings in history without rolling back the meter or the check date.
create function public.apply_equipment_meter() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 if new.owner_id is distinct from auth.uid() or new.day>(now() at time zone 'Pacific/Auckland')::date then
  raise exception 'Check owner and date' using errcode='42501';
 end if;
 perform 1 from public.business_equipment where owner_id=new.owner_id and id=new.machine_id
  and asset_id is not distinct from new.asset_id for update;
 if not found then raise exception 'Equipment link changed' using errcode='P0801'; end if;
 if new.asset_id is not null and new.meter is not null then
  update public.property_maintenance set
   details=(details-'snooze')||jsonb_build_object('hours',trim_scale(new.meter)::text,'readOn',new.day::text),
   revision=revision+1,updated_at=now()
   where owner_id=new.owner_id and not completed and details->>'savedAssetId'=new.asset_id::text
    and details->>'checkMonths' in ('1','3','6')
    and coalesce(details->>'readOn','')<=new.day::text
    and case when details->>'hours' ~ '^\d{1,8}(\.\d{1,2})?$' then (details->>'hours')::numeric<=new.meter else true end;
 end if;
 return new;
end $$;
revoke all on function public.apply_equipment_meter() from public,anon,authenticated;
create trigger apply_equipment_meter after insert on public.equipment_log for each row execute function public.apply_equipment_meter();

create function public.add_equipment_log(p_id uuid,p_machine uuid,p_asset uuid,p_day date,p_side text,p_category text,p_hours numeric,p_meter numeric,p_cost numeric)
returns void language plpgsql security definer set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 insert into public.equipment_log(owner_id,id,machine_id,asset_id,day,side,category,hours,meter,cost)
 values(auth.uid(),p_id,p_machine,p_asset,p_day,p_side,p_category,p_hours,p_meter,p_cost);
end $$;
revoke all on function public.add_equipment_log(uuid,uuid,uuid,date,text,text,numeric,numeric,numeric) from public,anon;
grant execute on function public.add_equipment_log(uuid,uuid,uuid,date,text,text,numeric,numeric,numeric) to authenticated;

-- Part of the same write as Finish work, including offline replay.
create function public.log_business_machine_use() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 if tg_op='UPDATE' and old.machine_use is not null then
  if old.machine_use is distinct from new.machine_use or old.equipment_id is distinct from new.equipment_id then
   raise exception 'Machine use already recorded' using errcode='P0802';
  end if;
  return new;
 end if;
 if new.machine_use is null then return new; end if;
 if new.owner_id is distinct from auth.uid() or not new.completed or new.entry_type<>'work' or new.work_date is null then
  raise exception 'Finish the visit first' using errcode='42501';
 end if;
 insert into public.equipment_log(owner_id,machine_id,asset_id,work_id,day,side,category,hours,meter)
 values(new.owner_id,new.equipment_id,(new.machine_use->>'asset')::uuid,new.id,new.work_date,'Business','Usage',
  (new.machine_use->>'hours')::numeric,(new.machine_use->>'meter')::numeric);
 return new;
end $$;
revoke all on function public.log_business_machine_use() from public,anon,authenticated;
create trigger business_machine_use after insert or update of machine_use,equipment_id on public.business_work
 for each row execute function public.log_business_machine_use();

-- Explicitly opened by the owner. Never return job titles, addresses or notes.
create function public.equipment_overview(p_machine uuid,p_asset uuid)
returns jsonb language plpgsql stable security invoker set search_path='' as $$
declare actor uuid:=auth.uid(); machine uuid; asset uuid;
begin
 perform public.refuse_assistant_token();
 if actor is null then raise exception 'Sign in' using errcode='42501'; end if;
 select e.id,e.asset_id into machine,asset from public.business_equipment e
  where e.owner_id=actor and (case when p_machine is null then e.asset_id=p_asset else e.id=p_machine end);
 if p_machine is null then asset:=p_asset; end if;
 return jsonb_build_object(
  'owner',actor,'machine',machine,'asset',asset,
  'machines',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'name',e.name,'reference',e.reference,'revision',e.revision,'asset',e.asset_id,'due',e.due_date,'until',e.unavailable_until) order by e.name)
   from public.business_equipment e where e.owner_id=actor),'[]'),
  'assets',coalesce((select jsonb_agg(jsonb_build_object('id',a.id,'name',a.name,'reference',a.model) order by a.name)
   from public.property_assets a join public.maintenance_properties p on p.id=a.property_id and p.owner_id=actor
   where a.owner_id=actor and p.is_primary),'[]'),
  'log',coalesce((select jsonb_agg(jsonb_build_object('day',l.day,'linked',l.asset_id is not null,'side',l.side,'category',l.category,'hours',l.hours,'meter',l.meter,'cost',l.cost) order by l.day desc,l.meter desc)
   from public.equipment_log l where l.owner_id=actor and ((l.machine_id=machine and l.side='Business' and (asset is null or l.asset_id is null or l.asset_id=asset))
   or (l.asset_id=asset and (machine is not null or l.side='Property')))),'[]'),
  'tasks',coalesce((select jsonb_agg(jsonb_build_object('day',t.day,'done',t.completed,'meter',t.details->>'hours','target',t.details->>'targetHours','check',t.details->>'checkMonths','readOn',t.details->>'readOn','cost',t.details->>'cost') order by t.day desc)
   from public.property_maintenance t where t.owner_id=actor and t.details->>'savedAssetId'=asset::text),'[]'),
  'renewals',coalesce((select jsonb_agg(jsonb_build_object('name',c.name,'day',c.due_date) order by c.due_date)
   from public.business_compliance c where c.owner_id=actor and c.equipment_id=machine),'[]'));
end $$;
revoke all on function public.equipment_overview(uuid,uuid) from public,anon;
grant execute on function public.equipment_overview(uuid,uuid) to authenticated;
commit;
