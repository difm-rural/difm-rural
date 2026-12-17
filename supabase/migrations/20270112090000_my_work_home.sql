begin;
-- Home needs counts only. Reuse the diary's accepted-work and NZ date rules.
create function public.business_home() returns jsonb
language plpgsql stable security invoker set search_path='' as $$
declare
 member_id uuid:=auth.uid();
 result jsonb;
 diary jsonb;
 today date;
begin
 perform public.refuse_assistant_token();
 if member_id is null then raise exception 'Sign in first.'; end if;
 select jsonb_build_object('listings',count(*),'live',count(*) filter(where is_active and closed_at is null))
 into result from public.services where provider_id=member_id;
 if not exists(select from public.business_settings where owner_id=member_id) then return result; end if;

 today:=(now() at time zone 'Pacific/Auckland')::date;
 diary:=public.business_diary(true);
 select result||jsonb_build_object(
  'name',diary#>>'{settings,name}',
  'today',count(*) filter(where day=today and entry_type is distinct from 'followup'),
  'upcoming',count(*) filter(where day between today+1 and today+7 and entry_type is distinct from 'followup'),
  'waiting',count(*) filter(where day is null),
  'due',count(*) filter(where entry_type='followup' and day<=today),
  'outstanding',(select count(*) from public.business_work
    where owner_id=member_id and invoice_amount>coalesce(received_amount,0))
 ) into result
 from jsonb_to_recordset((diary->'market')||(diary->'work')) as items(day date,entry_type text);
 return result;
end $$;
revoke all on function public.business_home() from public,anon;
grant execute on function public.business_home() to authenticated;
commit;
