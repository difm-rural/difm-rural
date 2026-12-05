-- Booking notices name the booked option ("<listing> — <option>"), like the
-- other booking notices since 20261206090000 (tester: a 5,000 L booking was
-- called by the 10,000 L listing title). Only the title expression changes.

CREATE OR REPLACE FUNCTION public.queue_due_work_completion_prompts()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_row record;
  v_count integer := 0;
begin
  for v_row in
    select ws.*,
           coalesce(j.title, case when bk.id is not null then public.booking_display_title(bk.id) end, 'confirmed work') as title
      from public.work_schedules ws
      left join public.jobs j on j.id = ws.job_id
      left join public.bookings bk on bk.id = ws.booking_id
      left join public.services s on s.id = bk.service_id
     where ws.completion_prompted_at is null
       and ws.expected_complete_at <= now()
       and (
         (ws.job_id is not null and j.status in ('accepted', 'in_progress'))
         or
         (ws.booking_id is not null and bk.status in ('confirmed', 'in_progress'))
       )
     for update of ws skip locked
  loop
    update public.work_schedules
       set completion_prompted_at = now(), updated_at = now()
     where id = v_row.id
       and completion_prompted_at is null;
    if not found then continue; end if;

    insert into public.notifications (user_id, type, body, metadata)
    values
      (
        v_row.provider_id,
        'work_completion_due',
        format('How did "%s" go? Mark it complete when the work''s done.', v_row.title),
        jsonb_strip_nulls(jsonb_build_object('job_id', v_row.job_id, 'booking_id', v_row.booking_id))
      ),
      (
        v_row.requester_id,
        'work_completion_due',
        format('How did "%s" go? You will be asked to confirm when the provider marks it complete.', v_row.title),
        jsonb_strip_nulls(jsonb_build_object('job_id', v_row.job_id, 'booking_id', v_row.booking_id))
      );
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

CREATE OR REPLACE FUNCTION public.send_running_late_notice(p_job_id uuid, p_booking_id uuid, p_minutes integer)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_schedule public.work_schedules;
  v_target uuid;
  v_title text;
begin
  perform public.refuse_assistant_token();
  if v_actor is null
     or (p_job_id is null) = (p_booking_id is null)
     or p_minutes not in (15, 30, 60)
  then
    raise exception 'Invalid late notice';
  end if;

  select * into v_schedule
    from public.work_schedules ws
   where (p_job_id is not null and ws.job_id = p_job_id)
      or (p_booking_id is not null and ws.booking_id = p_booking_id)
   for update;

  if v_schedule.id is null or v_actor not in (v_schedule.requester_id, v_schedule.provider_id) then
    raise exception 'Not authorised';
  end if;
  if v_schedule.last_late_notice_at > now() - interval '15 minutes' then
    raise exception 'A late notice was sent recently';
  end if;

  if p_job_id is not null then
    select title into v_title from public.jobs
     where id = p_job_id and status in ('accepted', 'in_progress');
  else
    select coalesce(public.booking_display_title(bk.id), 'service booking') into v_title
      from public.bookings bk left join public.services s on s.id = bk.service_id
     where bk.id = p_booking_id and bk.status in ('confirmed', 'in_progress');
  end if;
  if v_title is null then
    raise exception 'This work is no longer active';
  end if;

  v_target := case when v_actor = v_schedule.provider_id
    then v_schedule.requester_id else v_schedule.provider_id end;

  update public.work_schedules
     set last_late_notice_at = now(),
         last_late_notice_by = v_actor,
         last_late_minutes = p_minutes,
         updated_at = now()
   where id = v_schedule.id;

  insert into public.notifications (user_id, type, body, metadata)
  values (
    v_target,
    'running_late',
    format('The other party is running about %s minutes late for "%s".', p_minutes, v_title),
    jsonb_strip_nulls(jsonb_build_object(
      'job_id', p_job_id,
      'booking_id', p_booking_id,
      'minutes_late', p_minutes
    ))
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.set_work_arrival_window(p_job_id uuid, p_booking_id uuid, p_start timestamp with time zone, p_end timestamp with time zone, p_expected_complete timestamp with time zone DEFAULT NULL::timestamp with time zone)
 RETURNS work_schedules
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor uuid := auth.uid();
  v_requester uuid;
  v_provider uuid;
  v_title text;
  v_finish timestamptz;
  v_row public.work_schedules;
begin
  perform public.refuse_assistant_token();
  if v_actor is null or (p_job_id is null) = (p_booking_id is null) then
    raise exception 'Invalid schedule request';
  end if;
  if p_start <= now() or p_end <= p_start or p_end > p_start + interval '24 hours' then
    raise exception 'Choose an arrival time in the future and a finish time after it';
  end if;
  if p_expected_complete is not null
     and (p_expected_complete < p_end or p_expected_complete > p_start + interval '7 days') then
    raise exception 'Choose an arrival time in the future and a finish time after it';
  end if;
  v_finish := public.arrival_expected_finish(p_start, p_end, p_expected_complete);

  if p_job_id is not null then
    select j.requester_id, b.provider_id, j.title
      into v_requester, v_provider, v_title
      from public.jobs j
      join public.bids b on b.job_id = j.id and b.status = 'accepted'
     where j.id = p_job_id and j.status in ('accepted', 'in_progress');
  else
    select bk.requester_id, bk.provider_id, coalesce(public.booking_display_title(bk.id), 'service booking')
      into v_requester, v_provider, v_title
      from public.bookings bk
      left join public.services s on s.id = bk.service_id
     where bk.id = p_booking_id and bk.status in ('confirmed', 'in_progress');
  end if;

  if v_provider is null or v_actor <> v_provider then
    raise exception 'Only the confirmed provider can set the arrival window';
  end if;

  update public.work_schedules
     set arrival_start_at = p_start, arrival_end_at = p_end, expected_complete_at = v_finish,
         set_by = v_actor, completion_prompted_at = null, updated_at = now()
   where (p_job_id is not null and job_id = p_job_id)
      or (p_booking_id is not null and booking_id = p_booking_id)
  returning * into v_row;

  if v_row.id is null then
    insert into public.work_schedules (
      job_id, booking_id, requester_id, provider_id,
      arrival_start_at, arrival_end_at, expected_complete_at, set_by
    ) values (
      p_job_id, p_booking_id, v_requester, v_provider, p_start, p_end, v_finish, v_actor
    )
    returning * into v_row;
  end if;

  insert into public.notifications (user_id, type, body, metadata)
  values (
    v_requester, 'arrival_window_confirmed',
    format('Expected arrival for "%s": around %s.', coalesce(v_title, 'confirmed work'),
      to_char(p_start at time zone 'Pacific/Auckland', 'Dy FMDD Mon YYYY, FMHH12:MI am')),
    jsonb_strip_nulls(jsonb_build_object('job_id', p_job_id, 'booking_id', p_booking_id, 'work_schedule_id', v_row.id))
  );
  return v_row;
end;
$function$;
