begin;
-- Same owner and restrictive assistant policies as the existing billing columns.
-- The compact diary does not select documents. Repeat visits start empty.
alter table public.business_work add column documents jsonb
 check (documents is null or (entry_type='work' and jsonb_typeof(documents)='object'
   and octet_length(documents::text)<=2000000
   and (not (documents ? 'quote') or quote_amount is not null)
   and (not (documents ? 'invoice') or invoice_amount is not null)));
create unique index business_quote_number on public.business_work(owner_id,lower(trim(quote_ref)))
 where quote_ref is not null and documents ? 'quote';

create function public.business_keep_versions() returns trigger
language plpgsql security invoker set search_path='' as $$
declare
 path text[];
 history jsonb;
 updated jsonb;
begin
 perform public.refuse_assistant_token();
 foreach path slice 1 in array array[['copies','quote'],['copies','invoice'],['payments','entries']] loop
  if path[1]='payments' then path:=array['payments']; end if;
  history:=coalesce(old.documents#>path,'[]'::jsonb);
  updated:=coalesce(new.documents#>path,'[]'::jsonb);
  if jsonb_typeof(updated)<>'array' or exists (
   select from jsonb_array_elements(history) with ordinality as h(item,n)
    where (updated->(n::int-1)) is distinct from item
  ) then
   raise exception 'Billing versions and recorded payments cannot be replaced' using errcode='42501';
  end if;
 end loop;
 if old.documents ? 'copies' and
    (new.customer_id is distinct from old.customer_id or new.connection_id is distinct from old.connection_id) then
  raise exception 'Issued documents cannot be transferred' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function public.business_keep_versions() from public,anon,authenticated;
create trigger business_keep_versions before update of documents,customer_id,connection_id
 on public.business_work for each row execute function public.business_keep_versions();
commit;
