begin;

-- Only after an explicit Publish, for the duration of the existing posting
-- reservation. The ordinary listing-owner policies continue to cover edits.
grant select(posting_until) on public.private_listing_drafts to authenticated;
create policy "upload selected offering photos during publication"
 on storage.objects for insert to authenticated with check (
 bucket_id='service-photos' and name ~ '^[a-f0-9-]{36}/publish_[a-f0-9-]{36}(_thumb)?[.]jpg$'
 and not public.is_assistant_token()
 and exists (select 1 from public.private_listing_drafts d
   where d.id::text=split_part(name,'/',1) and d.owner_id=auth.uid()
     and d.posting_until>clock_timestamp() and not d.discarded)
);

-- Prevent enumeration of in-flight uploads in the public bucket. The bucket
-- still serves exact URLs, so use fresh random paths only on explicit publish.
create policy "hide unfinished offering uploads" on storage.objects as restrictive
 for select to public using (
 bucket_id<>'service-photos' or split_part(name,'/',2) !~ '^publish_'
 or exists(select 1 from public.services s where s.id::text=split_part(name,'/',1))
 or owner_id=auth.uid()::text
);
create policy "remove own interrupted uploads" on storage.objects for delete to authenticated using (
 bucket_id='service-photos' and split_part(name,'/',2) ~ '^publish_' and owner_id=auth.uid()::text
 and not public.is_assistant_token()
 and exists(select 1 from public.private_listing_drafts d
   where d.id::text=split_part(name,'/',1) and d.owner_id=auth.uid())
);
commit;
