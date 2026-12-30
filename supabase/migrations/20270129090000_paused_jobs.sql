begin;
alter table public.jobs drop constraint jobs_status_check;
alter table public.jobs add constraint jobs_status_check check(status in ('open','accepted','completed','cancelled','paused'));
alter table public.jobs add column pause_acknowledged boolean not null default false;
alter table public.jobs add column relist_after_pause uuid;

-- Never expose withdrawal notes or competing providers in the marketplace.
create table public.job_pauses (
 job_id uuid primary key references public.jobs on delete cascade,
 revision uuid not null default gen_random_uuid(),
 provider_id uuid not null, reason text not null,
 responses jsonb not null default '{}',
 outcome text check(outcome in ('closed','relisted','accepted'))
);
alter table public.job_pauses enable row level security;
revoke all on public.job_pauses from public,anon,authenticated;
create policy no_assistants on public.job_pauses as restrictive for all
 using(not public.is_assistant_token()) with check(not public.is_assistant_token());

create or replace view public.jobs_public with (security_invoker=false,security_barrier=true) as
select j.id,j.requester_id,j.title,j.description,j.category,j.price_type,j.price,j.status,j.visibility,
 j.hide_exact_location,j.location_area,j.schedule_type,j.scheduled_date,j.date_from,j.date_to,
 j.materials_type,j.access_conditions,j.photos,j.area_hectares,j.cancellation_reason,j.cancellation_note,j.created_at,
 case when public.can_see_job_location(j.id) then j.location_name
      when not j.hide_exact_location then coalesce(nullif(btrim(j.location_area),''),public.locality_from_address(j.location_name)) end as location_name,
 case when public.can_see_job_location(j.id) then j.latitude
      when not j.hide_exact_location then round(j.latitude::numeric,2) end as latitude,
 case when public.can_see_job_location(j.id) then j.longitude
      when not j.hide_exact_location then round(j.longitude::numeric,2) end as longitude,
 case when public.can_see_job_location(j.id) then j.location_note end as location_note,
 case when public.can_see_job_location(j.id) then j.area_polygon end as area_polygon,
 public.can_see_job_location(j.id) as location_exact,
 j.open_to_recommendations

from public.jobs j where
 case when j.status='paused' then not public.is_assistant_token() and
   (j.requester_id=auth.uid() or exists(
    select from public.job_pauses p join public.bids b on b.job_id=p.job_id
    where p.job_id=j.id and b.provider_id=auth.uid() and p.responses->>b.id::text in ('asked','confirmed','declined')))
 when j.status='cancelled' and exists(select from public.job_pauses p where p.job_id=j.id and p.outcome in ('closed','relisted'))
 then j.requester_id=auth.uid() and not public.is_assistant_token()
 else public.can_view_job(j.id) end;

create or replace function public.job_media_visible(p_job uuid,p_viewer uuid)
returns boolean language sql stable set search_path='' as $$
 select exists(select 1 from public.jobs j where j.id=p_job and (
  j.requester_id=p_viewer or (j.visibility='public' and j.status not in ('cancelled','paused'))
  or public.job_invitation_active(j.id,p_viewer) or public.job_awarded_to(j.id,p_viewer)
 ));
$$;

-- Only controlled transitions. A repeat posts a new job, with fresh offers and
-- dates. Retire the source atomically, never when the editor merely opens.
create function public.guard_job_pause() returns trigger language plpgsql security definer set search_path='' as $$
declare source public.jobs;
begin
 if tg_op='INSERT' then
  if new.status='paused' then raise exception 'Cannot create a paused job.'; end if;
  if new.repeated_from_job_id is not null then
   select * into source from public.jobs where id=new.repeated_from_job_id for update;
   if source.status='paused' then
    perform public.refuse_assistant_token();
    if source.requester_id is distinct from auth.uid() or new.requester_id<>source.requester_id or new.status<>'open'
     then raise exception 'Only the requester can re-list this job.'; end if;
    update public.job_pauses set outcome='relisted' where job_id=source.id and outcome is null
      and revision=new.relist_after_pause;
    if not found then raise exception 'Job changed. Refresh first.'; end if;
    perform set_config('rc.pause_transition',source.id::text,true);
    update public.jobs set status='cancelled' where id=source.id;
    perform set_config('rc.pause_transition','',true);
   elsif new.relist_after_pause is not null
    then raise exception 'This paused job has already been resolved. Refresh first.'; end if;
  end if;
 elsif (old.status='paused' or new.status='paused' or (old.status='cancelled' and new.status is distinct from old.status and exists(select from public.job_pauses where job_id=old.id)))
   and current_setting('rc.pause_transition',true) is distinct from old.id::text then
  raise exception 'Use the paused job actions.';
 end if;
 return new;
end $$;
revoke all on function public.guard_job_pause() from public,anon,authenticated;
create trigger guard_job_pause before insert or update on public.jobs for each row execute function public.guard_job_pause();

-- Neither participant can change the terms while availability is being checked.
create function public.freeze_paused_offer() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.jobs where id=new.job_id and status='paused') then
   raise exception 'Offers are frozen while the job is paused.';
 end if;
 return new;
end $$;
revoke all on function public.freeze_paused_offer() from public,anon,authenticated;
create trigger freeze_paused_offer before insert or update on public.bids for each row execute function public.freeze_paused_offer();

create or replace function public.withdraw_from_accepted_job(p_job_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job public.jobs;
  offer public.bids;
  reason text;
  provider_name text;

begin
  perform public.refuse_assistant_token();
  reason := nullif(trim(coalesce(p_reason, '')), '');
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  if reason is null then raise exception 'Say why you are withdrawing.'; end if;
  if length(reason) > 500 then raise exception 'Keep the reason under 500 characters.'; end if;
  select * into job from public.jobs where id = p_job_id for update;
  if not found then raise exception 'This job is unavailable.'; end if;
  select * into offer from public.bids where job_id = job.id and status = 'accepted' for update;
  if not found or offer.provider_id is distinct from auth.uid() then raise exception 'Only the accepted provider can withdraw.'; end if;
  if job.status not in ('accepted', 'in_progress') then raise exception 'This job can no longer be withdrawn from.'; end if;

  insert into public.job_withdrawals (job_id, provider_id, reason)
  values (job.id, offer.provider_id, reason)
  on conflict (provider_id, job_id) do update
    set reason = excluded.reason, withdrawn_at = excluded.withdrawn_at;


  perform set_config('rc.pause_transition',job.id::text,true);
  delete from public.bids where id=offer.id;
  delete from public.work_schedules where job_id=job.id;
  update public.jobs set status='paused',accepted_at=null,pause_acknowledged=false where id=job.id;
  insert into public.job_pauses(job_id,provider_id,reason) values(job.id,offer.provider_id,reason)
   on conflict(job_id) do update set revision=gen_random_uuid(),provider_id=excluded.provider_id,
    reason=excluded.reason,responses='{}',outcome=null;
  perform set_config('rc.pause_transition','',true);
  select nullif(split_part(trim(full_name),' ',1),'') into provider_name from public.profiles where id=offer.provider_id;
  insert into public.notifications(user_id,type,body,metadata)
   values(job.requester_id,'job_paused',format('%s withdrew from "%s". Your job is paused. Choose what to do next.',coalesce(provider_name,'The provider'),job.title),jsonb_build_object('job_id',job.id));
end $$;

-- Decisions are scoped to one withdrawal, not just a job that may pause again.
create function public.paused_job(p_job uuid,p_action text default 'read',p_revision uuid default null,p_bid uuid default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 j public.jobs;
 p public.job_pauses;
 b public.bids;
 actor uuid;
 own boolean;
 response text;
 target uuid;
 notice text;
begin
 perform public.refuse_assistant_token();
 actor:=auth.uid();
 select * into j from public.jobs where id=p_job and status='paused' for update;
 if not found or actor is null then raise exception 'This job is no longer paused.'; end if;
 own:=j.requester_id=actor;
 select * into p from public.job_pauses where job_id=j.id and outcome is null;
 if not found or (p_action<>'read' and p.revision is distinct from p_revision) then raise exception 'Refresh this job.'; end if;
 if not own and not exists(select from public.bids where job_id=j.id and provider_id=actor and p.responses ? id::text)
 then raise exception 'Unavailable.'; end if;
 if p_action='read' then
  return jsonb_build_object('revision',p.revision,'owner',own,'kept',j.pause_acknowledged,
   'reason',case when own then p.reason end,
   'name',case when own then (select full_name from public.profiles where id=p.provider_id) end,
   'offers',coalesce((select jsonb_agg(jsonb_build_object('id',o.id,'name',u.full_name,'amount',o.amount,
      'type',o.pricing_type,'message',o.message,'lines',o.line_items,'materials',o.materials,
      'duration',o.estimated_duration,'response',p.responses->>o.id::text) order by o.id)
      from public.bids o left join public.profiles u on u.id=o.provider_id
      where o.job_id=j.id and o.status='rejected' and (own or o.provider_id=actor)),'[]'));
 end if;
 perform set_config('rc.pause_transition',j.id::text,true);
 if own and p_action='keep' then
  update public.jobs set pause_acknowledged=true where id=j.id;
 elsif own and p_action='close' then
  update public.job_pauses set outcome='closed' where job_id=j.id;
  update public.jobs set status='cancelled' where id=j.id;
 else
  select * into b from public.bids where id=p_bid and job_id=j.id and status='rejected' for update;
  if not found then raise exception 'Offer unavailable.'; end if;
  response:=p.responses->>b.id::text;
  if own and p_action='ask' and response is null then
   response:='asked'; target:=b.provider_id;
   notice:=format('Are you still available for "%s"? Review your previous offer.',j.title);
  elsif not own and b.provider_id=actor and p_action in ('confirm','decline') and response='asked' then
   response:=case when p_action='confirm' then 'confirmed' else 'declined' end;
   target:=j.requester_id;
   notice:=format('A previous provider %s for "%s".',case when p_action='confirm' then 'confirmed availability' else 'is unavailable' end,j.title);
   update public.jobs set pause_acknowledged=false where id=j.id;
  elsif own and p_action='accept' and response='confirmed' then
   update public.job_pauses set outcome='accepted' where job_id=j.id;
   update public.jobs set status='accepted',accepted_at=now(),pause_acknowledged=false where id=j.id;
   update public.bids set status='pending',available_from=null,available_time=null,available_period=null where id=b.id;
   update public.bids set status='accepted' where id=b.id;
  else raise exception 'This choice is no longer available.'; end if;
  if target is not null then
   update public.job_pauses set responses=jsonb_set(responses,array[b.id::text],to_jsonb(response)) where job_id=j.id;
   insert into public.notifications(user_id,type,body,metadata) values(target,
    case when own then 'job_availability_request' else 'job_paused' end,notice,jsonb_build_object('job_id',j.id));
  end if;
 end if;
 perform set_config('rc.pause_transition','',true);
 return jsonb_build_object('ok',true);
end $$;
revoke all on function public.paused_job(uuid,text,uuid,uuid) from public,anon;
grant execute on function public.paused_job(uuid,text,uuid,uuid) to authenticated;
commit;
