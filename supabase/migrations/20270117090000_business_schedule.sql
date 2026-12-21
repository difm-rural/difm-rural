begin;
alter table public.business_work
 add column timing text not null default 'date' check(timing in ('date','morning','afternoon','week','ground','area','customer','materials')),
 add column week_of date,
 add column map_pin text not null default '' check(length(map_pin)<=48),
 add constraint business_flexible_date check(
  (timing='date' or (entry_type='work' and start_time is null))
  and ((timing='week' and week_of is not null and extract(isodow from week_of)=1 and day is null)
       or (timing<>'week' and week_of is null)));

-- Recheck access each time the map opens. Never include these points in the offline diary.
create function public.business_schedule_points() returns table(kind text,id uuid,latitude double precision,longitude double precision)
language plpgsql stable security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 return query
 select 'job'::text,j.id,j.latitude::float8,j.longitude::float8
 from public.jobs_public j join public.bids b on j.id=b.job_id
 where b.provider_id=auth.uid() and b.status='accepted' and j.location_exact is true
 and j.status in ('accepted','in_progress','awaiting_completion')
 and j.latitude is not null and j.longitude is not null
 union all
 select 'booking'::text,b.id,b.latitude::float8,b.longitude::float8
 from public.bookings b join public.services_public l on l.id=b.service_id
 where b.provider_id=auth.uid() and b.status in ('confirmed','in_progress','awaiting_completion')
 and l.kind not in ('grazing','hire','for_sale','lease')
 and b.latitude is not null and b.longitude is not null;
end $$;
revoke all on function public.business_schedule_points() from public,anon;
grant execute on function public.business_schedule_points() to authenticated;

-- One revision mismatch rolls the entire batch back. Never move marketplace records.
create function public.business_rain_delay(p_from date,p_to date,p_visits jsonb) returns integer
language plpgsql security invoker set search_path='' as $$
declare moved integer;
begin
 perform public.refuse_assistant_token();
 if p_from is null or p_to is null or p_to<=p_from or p_to<=(now() at time zone 'Pacific/Auckland')::date
    or p_visits is null or jsonb_typeof(p_visits)<>'array' or jsonb_array_length(p_visits) not between 1 and 100 then
  raise exception 'Invalid dates or selection' using errcode='22023';
 end if;
 update public.business_work w set day=p_to,revision=w.revision+1
 from jsonb_to_recordset(p_visits) as r(id uuid,revision integer)
 where w.owner_id=auth.uid() and w.id=r.id and w.revision=r.revision and w.day=p_from
 and not w.completed and w.started_at is null and w.entry_type='work' and w.source_job_id is null;
 get diagnostics moved=row_count;
 if moved<>jsonb_array_length(p_visits) then
  raise exception 'Schedule changed. Refresh before trying again.' using errcode='40001';
 end if;
 return moved;
end $$;
revoke all on function public.business_rain_delay(date,date,jsonb) from public,anon;
grant execute on function public.business_rain_delay(date,date,jsonb) to authenticated;
create or replace function public.business_next_visit() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 insert into public.business_work(owner_id,customer_id,connection_id,title,day,start_time,location,entry_type,repeat_rule,previous_id,work_area,equipment_id,site_id,timing,map_pin)
 values(new.owner_id,new.customer_id,new.connection_id,new.title,
  (new.day + case new.repeat_rule
    when 'weekly' then interval '7 days' when 'fortnightly' then interval '14 days'
    when 'monthly' then interval '1 month' when 'quarterly' then interval '3 months'
    when 'halfyear' then interval '6 months' when 'yearly' then interval '1 year' end)::date,
  new.start_time,new.location,new.entry_type,new.repeat_rule,new.id,new.work_area,new.equipment_id,new.site_id,
  case when new.timing in ('morning','afternoon') then new.timing else 'date' end,new.map_pin)
 on conflict(owner_id,previous_id) do nothing;
 return new;
end $$;
commit;
