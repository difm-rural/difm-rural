begin;

-- Preferences describe interest only. Never use these answers as authorisation.
create table public.property_setup (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 revision integer not null default 0,
 draft jsonb,
 preferences jsonb,
 check (length(draft::text)<=16000 and length(preferences::text)<=1000)
);
alter table public.property_setup enable row level security;
revoke all on public.property_setup from public,anon,authenticated;
grant select on public.property_setup to authenticated;
create policy owner_read on public.property_setup for select to authenticated
 using (owner_id=(select auth.uid()));
create policy deny_assistants on public.property_setup as restrictive for all to public
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());

-- A single transaction commits area changes, new equipment and the review.
-- Existing assets, services, work and map features are never rewritten.
create function public.save_property_setup(p_owner uuid,p_revision integer,p_draft jsonb,p_finish boolean)
returns void language plpgsql security definer set search_path='' as $$
declare
 item text;
begin
 perform public.refuse_assistant_token();
 if auth.uid() is null or auth.uid() is distinct from p_owner then raise insufficient_privilege; end if;
 if (jsonb_typeof(p_draft->'areas')='object' and jsonb_typeof(p_draft->'equipment')='array'
     and jsonb_array_length(p_draft->'equipment')<=40 and jsonb_typeof(p_draft->'ai')='object'
     and p_draft->'step' in ('0'::jsonb,'1'::jsonb,'2'::jsonb,'3'::jsonb)) is not true
 then raise exception 'Invalid setup'; end if;

 insert into public.property_setup(owner_id) values(p_owner) on conflict do nothing;
 update public.property_setup set revision=revision+1,
   draft=case when not p_finish then p_draft end,
   preferences=case when p_finish then p_draft->'ai' else preferences end
 where owner_id=p_owner and revision=p_revision;
 if not found then raise exception 'Reload setup' using errcode='P0002'; end if;

 if p_finish then
   insert into public.property_network_areas(owner_id,area,active)
    select p_owner,key,value::boolean from jsonb_each_text(p_draft->'areas')
    on conflict(owner_id,area) do update set active=excluded.active;
   for item in select jsonb_array_elements_text(p_draft->'equipment') loop
     if exists(select from public.property_assets where owner_id=p_owner and lower(name)=lower(btrim(item))) then
       raise exception 'Equipment already exists' using errcode='23505';
     end if;
     perform public.save_property_asset(p_owner,gen_random_uuid(),0,item,'machinery','','',false);
   end loop;
 end if;
end $$;
revoke all on function public.save_property_setup(uuid,integer,jsonb,boolean) from public,anon,authenticated;
grant execute on function public.save_property_setup(uuid,integer,jsonb,boolean) to authenticated;
commit;
