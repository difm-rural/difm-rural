-- Account must not provision a property or read inbox items to display permissions.
create function public.assistant_permission_summary() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare u uuid; result jsonb;
begin
 perform public.refuse_assistant_token();
 u:=auth.uid();
 if u is null then raise insufficient_privilege; end if;
 with sessions as (
  select s.oauth_client_id client,
    case when s.created_at <= (ch.grants->s.oauth_client_id::text->>'since')::timestamptz
      then ch.grants->s.oauth_client_id::text end as grant_data,
    b.can_read, b.can_suggest
  from auth.sessions s
  left join public.maintenance_properties mp on mp.owner_id=u and mp.is_primary
  left join public.property_channels ch on ch.owner_id=u and ch.property_id=mp.id
  left join public.business_permissions b on b.owner_id=u and b.client_id=s.oauth_client_id and b.session_id=s.id
  where s.user_id=u and s.oauth_client_id is not null and (s.not_after is null or s.not_after>now())
 ), access_counts as (
  select client,count(*) sessions,
    count(*) filter(where grant_data->>'read'='true') property_read,
    count(*) filter(where grant_data->>'submit'='true') property_suggest,
    count(*) filter(where can_read) business_read,
    count(*) filter(where can_suggest) business_suggest
  from sessions group by client
 )
 select coalesce(jsonb_object_agg(client,to_jsonb(a)-'client'),'{}') into result from access_counts a;
 return jsonb_build_object('owner',u,'access',result);
end $$;
revoke all on function public.assistant_permission_summary() from public,anon;
grant execute on function public.assistant_permission_summary() to authenticated;
