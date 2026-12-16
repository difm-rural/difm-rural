begin;
-- Home needs counts and the scheduling fields only. Run under the member's
-- existing row policies and never accept an owner supplied by the client.
create function public.home_property_summary() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
  member_id uuid := auth.uid();
  primary_id uuid;
  property jsonb;
begin
  perform public.refuse_assistant_token();
  if member_id is null then raise exception 'Sign in first.'; end if;
  select id into primary_id from public.maintenance_properties where owner_id=member_id and is_primary;
  select profile into property from public.private_property_maps where owner_id=member_id;
  return jsonb_build_object(
    'name', coalesce(property->>'name',''),
    'started', property is not null
      or exists(select from public.property_setup where owner_id=member_id and preferences is not null)
      or exists(select from public.property_network_areas where owner_id=member_id and active)
      or exists(select from public.property_network_contacts where owner_id=member_id)
      or exists(select from public.property_maintenance where owner_id=member_id and property_id=primary_id),
    'draft', exists(select from public.property_setup where owner_id=member_id and draft is not null),
    'pending', (select count(*) from public.property_inbox where owner_id=member_id and property_id=primary_id and status='pending'),
    'suppliers', (select count(*) from public.property_suppliers where owner_id=member_id and property_id=primary_id),
    -- Same identity rules as propertyAssets. A task referencing a mapped
    -- feature or saved machine must not count that asset twice.
    'assets', (select count(key) from (
      select 'saved:'||id::text as key from public.property_assets where owner_id=member_id and property_id=primary_id
      union select 'map:'||(feature->>'id') from jsonb_array_elements(property->'features') feature
      union select coalesce('saved:'||nullif(details->>'savedAssetId',''),
          'map:'||nullif(details->>'assetId',''),'name:'||lower(nullif(trim(details->>'asset'),'')))
        from public.property_maintenance where owner_id=member_id and property_id=primary_id
    ) assets),
    'tasks', (select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
      'name',details->>'name','day',day,'timing',details->>'timing','reminder',details->>'reminder',
      'snooze',details->>'snooze','hours',details->>'hours','targetHours',details->>'targetHours',
      'checkMonths',details->>'checkMonths','readOn',details->>'readOn')) order by day,id),'[]')
      from public.property_maintenance where owner_id=member_id and property_id=primary_id and not completed)
  );
end $$;
revoke all on function public.home_property_summary() from public,anon;
grant execute on function public.home_property_summary() to authenticated;

-- Keep existing region, dates, delivery limits, opt-outs and dismissals.
-- Include the intended audience so changing modes works without another fetch.
create function public.home_seasonal_campaigns()
returns table(id uuid,title text,body text,category text,capability text,primary_action text,audience text)
language plpgsql security definer set search_path='' as $$
begin
  perform public.refuse_assistant_token();
  return query select e.id,e.title,e.body,e.category,e.capability,e.primary_action,c.audience
    from public.get_my_seasonal_campaigns() e join public.seasonal_campaigns c on c.id=e.id
    order by e.priority desc,e.starts_on,e.id;
end $$;
revoke all on function public.home_seasonal_campaigns() from public,anon;
grant execute on function public.home_seasonal_campaigns() to authenticated;
commit;
