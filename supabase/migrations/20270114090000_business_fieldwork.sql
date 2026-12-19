begin;
-- Reuse the provider-owned diary, including its restrictive assistant policy.
-- The full diary already returns these columns. Compact Home stays unchanged.
alter table public.business_work
 add column started_at timestamptz,
 add column actual_hours numeric(6,2) check(actual_hours > 0 and actual_hours <= 9999.99),
 add column materials text check(length(materials)<=600),
 add constraint fieldwork_only check(entry_type='work' or
  (started_at is null and actual_hours is null and materials is null));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values ('business-work','business-work',false,10485760,array['image/jpeg','image/png','image/webp']);
create function public.owns_business_photo(path text) returns boolean
 language plpgsql stable security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 return split_part(path,'/',1)=(select auth.uid())::text
  and path ~ '^[a-f0-9-]{36}/[a-f0-9-]{36}/(before|after)-[a-f0-9-]{36}[.](jpg|png|webp)$'
  and exists(select from public.business_work m where m.entry_type='work' and m.owner_id=(select auth.uid())
   and m.id::text=split_part(path,'/',2));
end $$;
revoke all on function public.owns_business_photo(text) from public,anon;
grant execute on function public.owns_business_photo(text) to authenticated;
create policy business_photo_file_read on storage.objects for select to authenticated
 using(bucket_id='business-work' and public.owns_business_photo(name));
create policy business_photo_file_create on storage.objects for insert to authenticated
 with check(bucket_id='business-work' and public.owns_business_photo(name));
create policy business_photo_file_remove on storage.objects for delete to authenticated
 using(bucket_id='business-work' and public.owns_business_photo(name));
-- Also constrain broader permissive policies on this shared table.
create policy business_photo_owner_only on storage.objects as restrictive for all to authenticated
 using(bucket_id<>'business-work' or public.owns_business_photo(name))
 with check(bucket_id<>'business-work' or public.owns_business_photo(name));
create policy business_photo_not_anon on storage.objects as restrictive for all to anon
 using(bucket_id<>'business-work') with check(bucket_id<>'business-work');
create policy business_photo_immutable on storage.objects as restrictive for update to authenticated
 using(bucket_id<>'business-work') with check(bucket_id<>'business-work');
-- Do not strand files when a visit is deleted or converted to a follow-up.
create function public.business_keep_photos() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 if exists(select from storage.objects where bucket_id='business-work'
  and name like old.owner_id::text||'/'||old.id::text||'/%') then
  raise exception using errcode='P0701', message='Remove the visit photos first.';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function public.business_keep_photos() from public,anon,authenticated;
create trigger business_photos_delete before delete on public.business_work
 for each row when (old.owner_id=auth.uid()) execute function public.business_keep_photos();
create trigger business_photos_change before update of entry_type on public.business_work
 for each row when (old.entry_type='work' and new.entry_type<>'work') execute function public.business_keep_photos();
commit;
