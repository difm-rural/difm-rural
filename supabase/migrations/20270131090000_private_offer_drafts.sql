begin;
-- A draft is never a bid. No requester access, chat eligibility or notifications.
create table public.private_offer_drafts (
 owner_id uuid not null references auth.users on delete cascade,
 job_id uuid not null references public.jobs on delete cascade,
 primary key(owner_id,job_id),
 revision integer not null, last_write uuid not null,
 body jsonb, send_id uuid, updated_at timestamptz not null default clock_timestamp()
);
create index offer_drafts_recent on public.private_offer_drafts(owner_id,updated_at desc) where body is not null;
alter table public.private_offer_drafts enable row level security;
revoke all on public.private_offer_drafts from public,anon,authenticated;
grant select(owner_id,job_id,revision,body,updated_at) on public.private_offer_drafts to authenticated;
create policy own_offer_drafts on public.private_offer_drafts for select to authenticated using(owner_id=auth.uid());
create policy no_assistants on public.private_offer_drafts as restrictive for all
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

create function public.write_offer_draft(p_owner uuid,p_job uuid,p_revision integer,p_write uuid,p_action text,p_body jsonb default null)
returns integer language plpgsql security definer set search_path='' as $$
declare d public.private_offer_drafts; n integer; available boolean;
begin
 perform public.refuse_assistant_token();
 if auth.uid() is null or auth.uid() is distinct from p_owner or p_job is null or p_write is null or
    p_action is null or p_action not in ('save','discard','post') then raise exception 'Invalid draft.'; end if;
 select status='open' and requester_id<>p_owner into available from public.jobs where id=p_job for share;
 perform pg_advisory_xact_lock(hashtextextended(p_owner::text||p_job::text,0));
 select * into d from public.private_offer_drafts where owner_id=p_owner and job_id=p_job for update;
 if d.last_write=p_write then return d.revision; end if;
 if coalesce(d.revision,0) is distinct from p_revision then
   raise exception 'Offer draft changed.' using errcode='P0D01'; end if;
 if p_action='discard' then
   if d.body is null then raise exception 'No draft.' using errcode='P0D01'; end if;
   -- Keep only the revision marker so delayed writes cannot restore a discard.
   p_body:=null;
 else
   if available is not true or not public.can_view_job(p_job) or
     exists(select from public.bids where job_id=p_job and provider_id=p_owner and status in ('pending','accepted'))
     then raise exception 'Job unavailable.' using errcode='P0D02'; end if;
   if jsonb_typeof(p_body) is distinct from 'object' or octet_length(p_body::text)>65536 or
      jsonb_typeof(p_body->'items') is distinct from 'array' or jsonb_array_length(p_body->'items') not between 1 and 12
     then raise exception 'Invalid offer fields.'; end if;
 end if;
 insert into public.private_offer_drafts(owner_id,job_id,revision,last_write,body,send_id)
 values(p_owner,p_job,p_revision+1,p_write,p_body,case when p_action='post' then p_write end)
 on conflict(owner_id,job_id) do update set revision=excluded.revision,last_write=excluded.last_write,
 body=excluded.body,send_id=excluded.send_id,updated_at=clock_timestamp() returning revision into n;
 return n;
end $$;
revoke all on function public.write_offer_draft(uuid,uuid,integer,uuid,text,jsonb) from public,anon;
grant execute on function public.write_offer_draft(uuid,uuid,integer,uuid,text,jsonb) to authenticated;

-- Bind the existing bid insert to the exact send attempt. If a newer save
-- or discard won the race, abort. A failed insert always retains the draft.
create function public.retire_offer_draft() returns trigger language plpgsql security definer set search_path='' as $$
declare d public.private_offer_drafts;
begin
 perform pg_advisory_xact_lock(hashtextextended(new.provider_id::text||new.job_id::text,0));
 select * into d from public.private_offer_drafts where owner_id=new.provider_id and job_id=new.job_id for update;
 if found then
  if d.send_id is distinct from new.id or not exists(select from public.jobs where id=new.job_id and status='open' for share)
    then raise exception 'Reopen the current offer draft.' using errcode='P0D01'; end if;
  delete from public.private_offer_drafts where owner_id=new.provider_id and job_id=new.job_id;
 end if;
 return new;
end $$;
revoke all on function public.retire_offer_draft() from public,anon,authenticated;
create trigger retire_offer_draft after insert on public.bids for each row execute function public.retire_offer_draft();
commit;
