-- One primary property today. Keep ownership separate from property identity so
-- future properties and delegated access need no changes to task identifiers.
begin;
create table public.maintenance_properties (
 id uuid primary key default gen_random_uuid(),
 owner_id uuid not null references auth.users(id) on delete cascade,
 is_primary boolean not null default true,
 unique(owner_id,id)
);
create unique index maintenance_primary on public.maintenance_properties(owner_id) where is_primary;
create table public.property_maintenance (
 id uuid primary key,
 owner_id uuid not null,
 property_id uuid not null,
 foreign key(owner_id,property_id) references public.maintenance_properties(owner_id,id) on delete cascade,
 revision integer not null default 1,
 -- A completed occurrence is an independent snapshot, including its provider.
 series_id uuid not null,
 completed boolean not null default false,
 day date not null check(day between date '1900-01-01' and date '9999-12-31'),
 details jsonb not null check(jsonb_typeof(details)='object' and octet_length(details::text)<=12000
   and coalesce(length(btrim(details->>'name')),0) between 1 and 100
   and coalesce(length(details->>'notes'),0)<=1200),
 updated_at timestamptz not null default now()
);
create index maintenance_calendar on public.property_maintenance(owner_id,property_id,completed,day,id);
alter table public.maintenance_properties enable row level security;
alter table public.property_maintenance enable row level security;
revoke all on public.maintenance_properties,public.property_maintenance from public,anon,authenticated;
grant select on public.maintenance_properties,public.property_maintenance to authenticated;
create policy maintenance_property_read on public.maintenance_properties for select to authenticated using(owner_id=(select auth.uid()));
create policy maintenance_entry_read on public.property_maintenance for select to authenticated using(owner_id=(select auth.uid()));

-- A stale device cannot complete a second occurrence, overwrite another edit
-- or remove a rescheduled task. An invalid next date rolls back history too.
create function public.save_property_maintenance(
 p_owner uuid,p_action text,p_id uuid,p_revision integer,p_day date,p_details jsonb,p_next date
) returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 prop uuid;
 task public.property_maintenance;
begin
 if actor is null or actor is distinct from p_owner then raise exception 'Sign in again'; end if;
 if p_action in ('complete','log') and p_day>(now() at time zone 'Pacific/Auckland')::date then
   raise exception 'Completion date is in the future';
 end if;
 if p_action in ('create','log') then
   insert into public.maintenance_properties(owner_id) values(actor) on conflict (owner_id) where is_primary do nothing;
   select id into strict prop from public.maintenance_properties where owner_id=actor and is_primary;
   insert into public.property_maintenance(id,owner_id,property_id,series_id,completed,day,details)
    values(p_id,actor,prop,p_id,p_action='log',p_day,p_details);
   return;
 end if;
 select m.* into task from public.property_maintenance m join public.maintenance_properties p on p.id=m.property_id
 where m.owner_id=actor and p.is_primary and m.id=p_id and m.revision=p_revision and not m.completed for update of m;
 if not found then raise exception 'Maintenance changed. Refresh and try again.' using errcode='P0002'; end if;
 if p_action='complete' then
   if (task.details->>'repeat'='once') is distinct from (p_next is null) or p_next<=p_day then
     raise exception 'Invalid next occurrence';
   end if;
   insert into public.property_maintenance(id,owner_id,property_id,series_id,completed,day,details)
    values(gen_random_uuid(),actor,task.property_id,task.id,true,p_day,
      task.details || jsonb_build_object('who',p_details->>'who','notes',p_details->>'notes','cost',p_details->>'cost'));
   if p_next is not null then
     update public.property_maintenance set day=p_next,details=details-'snooze',revision=revision+1,updated_at=now() where id=task.id;
     return;
   end if;
 elsif p_action='edit' then
   update public.property_maintenance set day=p_day,details=p_details,revision=revision+1,updated_at=now() where id=task.id;
   return;
 elsif p_action is distinct from 'remove' then
   raise exception 'Unknown maintenance action';
 end if;
 delete from public.property_maintenance where id=task.id;
end $$;
revoke all on function public.save_property_maintenance(uuid,text,uuid,integer,date,jsonb,date) from public,anon,authenticated;
grant execute on function public.save_property_maintenance(uuid,text,uuid,integer,date,jsonb,date) to authenticated;
commit;
