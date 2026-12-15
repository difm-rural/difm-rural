begin;
-- No location or calendar row is required. As with maintenance, all writes
-- resolve the member's own primary property on the server.
create table public.property_assets (
 id uuid primary key,
 owner_id uuid not null,
 property_id uuid not null,
 foreign key(owner_id,property_id) references public.maintenance_properties(owner_id,id) on delete cascade,
 name text not null check(length(btrim(name)) between 1 and 120),
 area text not null default '' check(length(area)<=40),
 model text not null default '' check(length(model)<=100),
 notes text not null default '' check(length(notes)<=1200),
 revision integer not null default 1,
 created_at timestamptz not null default now()
);
create index property_assets_owner on public.property_assets(owner_id,property_id,created_at,id);
alter table public.property_assets enable row level security;
revoke all on public.property_assets from public,anon,authenticated;
grant select on public.property_assets to authenticated;
create policy property_assets_read on public.property_assets for select to authenticated
 using(owner_id=(select auth.uid()));

-- Serialize linking and removal, including saves from a stale second device.
create function public.check_saved_asset_link() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform 1 from public.property_assets where id=(new.details->>'savedAssetId')::uuid
  and owner_id=new.owner_id and property_id=new.property_id for key share;
 if not found then raise exception 'Refresh your assets' using errcode='23503'; end if;
 return new;
end $$;
revoke all on function public.check_saved_asset_link() from public,anon,authenticated;
create trigger check_saved_asset_link before insert or update of details on public.property_maintenance
 for each row when (new.details->>'savedAssetId' is not null) execute function public.check_saved_asset_link();

create function public.save_property_asset(
 p_owner uuid,p_id uuid,p_revision integer,p_name text,p_area text,p_model text,p_notes text,p_remove boolean
) returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 prop uuid;
begin
 if actor is null or actor is distinct from p_owner then raise exception 'Sign in again'; end if;
 if p_revision=0 and not p_remove then
   insert into public.maintenance_properties(owner_id) values(actor)
    on conflict (owner_id) where is_primary do nothing;
 end if;
 select id into strict prop from public.maintenance_properties where owner_id=actor and is_primary;
 if p_remove then
   perform 1 from public.property_assets where id=p_id and owner_id=actor and property_id=prop for update;
   if exists(select from public.property_maintenance where owner_id=actor and property_id=prop
      and details->>'savedAssetId'=p_id::text) then
     raise exception 'Asset has linked work' using errcode='23503';
   end if;
   delete from public.property_assets where id=p_id and owner_id=actor and property_id=prop and revision=p_revision;
 elsif p_revision=0 then
   insert into public.property_assets(id,owner_id,property_id,name,area,model,notes)
    values(p_id,actor,prop,btrim(p_name),p_area,btrim(p_model),btrim(p_notes));
 else
   update public.property_assets set name=btrim(p_name),area=p_area,model=btrim(p_model),notes=btrim(p_notes),revision=revision+1
    where id=p_id and owner_id=actor and property_id=prop and revision=p_revision;
 end if;
 if not found then raise exception 'Refresh your assets' using errcode='P0002'; end if;
end $$;
revoke all on function public.save_property_asset(uuid,uuid,integer,text,text,text,text,boolean) from public,anon,authenticated;
grant execute on function public.save_property_asset(uuid,uuid,integer,text,text,text,text,boolean) to authenticated;
commit;
