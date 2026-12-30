begin;

-- Separate from jobs, discovery, invitations and assistant feeds. Store small
-- re-encoded JPEGs out of line so changing one word doesn't upload them again.
create table public.private_job_drafts (
 id uuid primary key, owner_id uuid not null references auth.users on delete cascade,
 revision integer not null default 1, step integer not null check(step between 0 and 4),
 body jsonb not null, photos jsonb not null default '[]',
 updated_at timestamptz not null default clock_timestamp(),
 last_write uuid not null, posting_until timestamptz, posting_editor uuid, discarded boolean not null default false
);
create index draft_jobs_recent on public.private_job_drafts(owner_id,updated_at desc) where not discarded;
alter table public.private_job_drafts enable row level security;
revoke all on public.private_job_drafts from public,anon,authenticated;
grant select(id,owner_id,revision,step,body,photos,updated_at,discarded) on public.private_job_drafts to authenticated;
create policy draft_author on public.private_job_drafts for select to authenticated using(owner_id=auth.uid() and not discarded);
create policy no_assistants on public.private_job_drafts as restrictive for all
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

create function public.write_job_draft(p_owner uuid,p_id uuid,p_revision integer,p_write uuid,p_action text,
 p_step integer default 0,p_body jsonb default null,p_photos jsonb default null,p_editor uuid default null)
returns integer language plpgsql security definer set search_path='' as $$
declare d public.private_job_drafts; photo jsonb; n integer;
begin
 perform public.refuse_assistant_token();
 if auth.uid() is null or auth.uid() is distinct from p_owner or p_id is null or p_write is null
   or p_action is null or p_action not in ('save','post','discard') then raise exception 'Invalid draft.'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_id::text,0));
 select * into d from public.private_job_drafts where id=p_id for update;
 if exists(select from public.jobs where id=p_id) or (d.id is not null and d.owner_id<>p_owner)
   then raise exception 'Draft unavailable.' using errcode='P0D01'; end if;
 if d.last_write=p_write then return d.revision; end if;
 if d.discarded or coalesce(d.revision,0) is distinct from p_revision then
   raise exception 'Draft changed.' using errcode='P0D01'; end if;
 if d.posting_until>clock_timestamp() and (p_editor is null or p_editor is distinct from d.posting_editor)
   then raise exception 'Posting in progress.' using errcode='P0D01'; end if;
 if p_action='discard' then
  -- A content-free tombstone stops a delayed create from restoring a discard.
  p_body:='{}'; p_photos:='[]'; p_step:=0;
 else
  if jsonb_typeof(p_body) is distinct from 'object' or octet_length(p_body::text)>98304 or
     jsonb_typeof(p_body->'title') is distinct from 'string' or p_step not between 0 and 4
  then raise exception 'Invalid draft fields.'; end if;
  if p_photos is not null then
   if jsonb_typeof(p_photos)<>'array' or jsonb_array_length(p_photos)>6 then raise exception 'Invalid photos.'; end if;
   for photo in select value from jsonb_array_elements(p_photos) loop
    if jsonb_typeof(photo)<>'string' or length(photo#>>'{}')>1398104 or left(photo#>>'{}',4)<>'/9j/'
     or octet_length(decode(photo#>>'{}','base64'))>1048576 then raise exception 'Invalid draft photo.'; end if;
   end loop;
  end if;
 end if;
 insert into public.private_job_drafts(id,owner_id,step,body,photos,last_write,posting_until,posting_editor,discarded)
 values(p_id,p_owner,p_step,p_body,coalesce(p_photos,'[]'),p_write,
  case when p_action='post' then clock_timestamp()+interval '3 minutes' end,p_editor,p_action='discard')
 on conflict(id) do update set revision=d.revision+1,body=excluded.body,step=excluded.step,
  photos=coalesce(p_photos,d.photos),updated_at=clock_timestamp(),last_write=p_write,
  posting_until=excluded.posting_until,posting_editor=excluded.posting_editor,discarded=excluded.discarded returning revision into n;
 return n;
end $$;
revoke all on function public.write_job_draft(uuid,uuid,integer,uuid,text,integer,jsonb,jsonb,uuid) from public,anon;
grant execute on function public.write_job_draft(uuid,uuid,integer,uuid,text,integer,jsonb,jsonb,uuid) to authenticated;

-- Both direct inserts and private gallery publishing use the draft UUID.
-- Retire in the same transaction so a failed post leaves the draft intact.
create function public.retire_job_draft() returns trigger language plpgsql security definer set search_path='' as $$
declare d public.private_job_drafts;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.id::text,0));
 select * into d from public.private_job_drafts where id=new.id for update;
 if found then
  if d.owner_id is distinct from new.requester_id or d.discarded or d.posting_until is null or d.posting_until<clock_timestamp()
    then raise exception 'Refresh the draft before posting.' using errcode='P0D01'; end if;
  -- The Web editor preserves a traced App boundary only while the pin stays put.
  if new.area_polygon is null and jsonb_typeof(d.body->'area_polygon')='array' and
     jsonb_array_length(d.body->'area_polygon')>=3 and new.latitude is not distinct from nullif(d.body->>'latitude','')::float8
     and new.longitude is not distinct from nullif(d.body->>'longitude','')::float8 then
   new.area_polygon:=d.body->'area_polygon';
   new.area_hectares:=(d.body->>'area_hectares')::numeric;
  end if;
  delete from public.private_job_drafts where id=new.id;
 end if;
 return new;
end $$;
revoke all on function public.retire_job_draft() from public,anon,authenticated;
create trigger retire_job_draft before insert on public.jobs for each row execute function public.retire_job_draft();
commit;
