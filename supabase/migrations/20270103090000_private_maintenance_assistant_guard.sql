-- A connected assistant has the same auth.uid() as the member. Deny
-- private property data independently of every permissive owner policy.
begin;

create policy "Assistants cannot read" on public.maintenance_properties
 as restrictive for select to public using (not public.is_assistant_token());
create policy "Assistants cannot insert" on public.maintenance_properties
 as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update" on public.maintenance_properties
 as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy "Assistants cannot delete" on public.maintenance_properties
 as restrictive for delete to public using (not public.is_assistant_token());

create policy "Assistants cannot read" on public.property_maintenance
 as restrictive for select to public using (not public.is_assistant_token());
create policy "Assistants cannot insert" on public.property_maintenance
 as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update" on public.property_maintenance
 as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy "Assistants cannot delete" on public.property_maintenance
 as restrictive for delete to public using (not public.is_assistant_token());

create policy "Assistants cannot read" on public.property_assets
 as restrictive for select to public using (not public.is_assistant_token());
create policy "Assistants cannot insert" on public.property_assets
 as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update" on public.property_assets
 as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy "Assistants cannot delete" on public.property_assets
 as restrictive for delete to public using (not public.is_assistant_token());

-- SECURITY DEFINER writes run as the function owner. Guard the entry points
-- too, preserving both the original and work-history versions of the RPC.
do $migration$
declare
 fn regprocedure;
 definition text;
 old_guard constant text := $old$ if public.is_assistant_token() then raise exception 'Read only'; end if;$old$;
 guard constant text := ' perform public.refuse_assistant_token();';
 marker constant text := E'\nbegin\n';
begin
 foreach fn in array array[
  'public.save_property_asset(uuid,uuid,integer,text,text,text,text,boolean)'::regprocedure,
  'public.save_property_maintenance(uuid,text,uuid,integer,date,jsonb,date)'::regprocedure
 ] loop
  definition:=replace(pg_get_functiondef(fn),E'\r\n',E'\n');
  definition:=replace(definition,old_guard||E'\n','');
  if strpos(definition,marker||' if actor is null')=0 then
   raise exception 'Unexpected entry point for %',fn;
  end if;
  execute replace(definition,marker||' if actor is null',marker||guard||E'\n if actor is null');
  if not exists(select from pg_proc where oid=fn and prosecdef and strpos(prosrc,marker||guard)>0) then
   raise exception 'Missing assistant refusal for %',fn;
  end if;
 end loop;
 if (select count(*) from pg_policies where schemaname='public'
     and tablename in ('maintenance_properties','property_maintenance','property_assets')
     and permissive='RESTRICTIVE' and policyname in
       ('Assistants cannot read','Assistants cannot insert','Assistants cannot update','Assistants cannot delete'))<>12
 then raise exception 'Incomplete My Property assistant guards'; end if;
end $migration$;

commit;
