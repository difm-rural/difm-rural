begin;
-- Saving an RC job a second time opens its record, even across devices.
create unique index maintenance_import_once on public.property_maintenance(owner_id,(details->>'source'))
 where completed and details->>'source' like 'record:%';

create or replace function public.save_property_maintenance(
 p_owner uuid,p_action text,p_id uuid,p_revision integer,p_day date,p_details jsonb,p_next date
) returns void language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 prop uuid;
 task public.property_maintenance;
begin
 if public.is_assistant_token() then raise exception 'Read only'; end if;
 if actor is null or actor is distinct from p_owner then raise exception 'Sign in again'; end if;
 if p_action in ('complete','log','record') and p_day>(now() at time zone 'Pacific/Auckland')::date then
   raise exception 'Completion date is in the future';
 end if;
 if p_action='record' then
   update public.property_maintenance m set day=p_day,details=p_details,revision=m.revision+1,updated_at=now()
   from public.maintenance_properties p
   where m.owner_id=actor and p.id=m.property_id and p.is_primary and m.id=p_id and m.completed
    and m.revision=p_revision and (m.details->>'source') is not distinct from (p_details->>'source');
   if not found then raise exception 'History changed' using errcode='P0002'; end if;
   return;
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
      task.details || jsonb_build_object('who',p_details->>'who','notes',p_details->>'notes','cost',p_details->>'cost',
        'description',p_details->>'description','warranty',p_details->>'warranty','followUp',p_details->>'followUp',
        'provider',p_details->>'provider','contact',p_details->>'contact'));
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

-- Files live under owner/record/kind-uuid.ext. A file can only be added
-- after the record exists. No public URLs or arbitrary object keys in JSON.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('property-work','property-work',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf']);
create function public.owns_work_file(path text) returns boolean
 language sql stable security invoker set search_path='' as $$
 select not public.is_assistant_token()
  and split_part(path,'/',1)=(select auth.uid())::text
  and path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/(before|after|invoice|receipt)-[a-f0-9-]{36}[.](jpg|png|webp|pdf)$'
  and exists(select from public.property_maintenance m where m.completed and m.owner_id=(select auth.uid())
   and m.id::text=split_part(path,'/',2))
$$;
revoke all on function public.owns_work_file(text) from public,anon;
grant execute on function public.owns_work_file(text) to authenticated;
create policy work_file_read on storage.objects for select to authenticated
 using(bucket_id='property-work' and public.owns_work_file(name));
create policy work_file_create on storage.objects for insert to authenticated
 with check(bucket_id='property-work' and public.owns_work_file(name));
create policy work_file_remove on storage.objects for delete to authenticated
 using(bucket_id='property-work' and public.owns_work_file(name));
-- Also constrain broader permissive policies on this shared table.
create policy work_owner_only on storage.objects as restrictive for all to authenticated
 using(bucket_id<>'property-work' or public.owns_work_file(name))
 with check(bucket_id<>'property-work' or public.owns_work_file(name));
create policy work_not_anon on storage.objects as restrictive for all to anon
 using(bucket_id<>'property-work') with check(bucket_id<>'property-work');
create policy work_immutable on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'property-work') with check(bucket_id<>'property-work');
commit;
