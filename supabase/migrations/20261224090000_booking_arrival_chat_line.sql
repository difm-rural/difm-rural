-- E2E test (Dec 2026, Pat offering -> Rita booking): setting or changing a
-- booking's arrival time left no trace in the booking chat. Post a status line
-- from the provider, like the other booking steps:
--   first time  -> "Arrival time set: around Sat 12 Dec 2026, 9:00 am."
--   later       -> "Arrival time changed: around Sat 12 Dec 2026, 9:00 am."
-- The arrival_window_confirmed notice (in-app + push) is unchanged, so the line
-- is a booking event (no extra "New message" notice). The app and website show
-- it as "<name> set the arrival time: around ..." (shared/chatEvents.ts).
-- Jobs are unchanged.

begin;

create or replace function public.is_booking_payment_event(p_content text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_content, '') like 'Payment details for this booking:%'
      or coalesce(p_content, '') = 'I''ve paid ✓'
      or coalesce(p_content, '') like 'Booking confirmed: delivery %'
      or coalesce(p_content, '') like 'Booking confirmed: % Scheduled for %'
      or coalesce(p_content, '') = 'Booking marked complete ✓'
      or coalesce(p_content, '') like 'Withdrew this booking request.%'
      or coalesce(p_content, '') like 'Asked to cancel this booking.%'
      or coalesce(p_content, '') = 'Confirmed the cancellation.'
      or coalesce(p_content, '') like 'Declined this booking request.%'
      or coalesce(p_content, '') like 'Arrival time set: around %'
      or coalesce(p_content, '') like 'Arrival time changed: around %'
$$;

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
  v_had_arrival boolean := false;
  v_when text;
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

  select coalesce(bool_or(arrival_start_at is not null), false) into v_had_arrival
    from public.work_schedules
   where (p_job_id is not null and job_id = p_job_id)
      or (p_booking_id is not null and booking_id = p_booking_id);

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

  v_when := to_char(p_start at time zone 'Pacific/Auckland', 'Dy FMDD Mon YYYY, FMHH12:MI am');

  -- Bookings: a status line in the booking chat (no "New message" notice,
  -- see is_booking_payment_event).
  if p_booking_id is not null then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (p_booking_id, v_provider, v_requester,
      case when v_had_arrival then 'Arrival time changed: around ' else 'Arrival time set: around ' end || v_when || '.');
  end if;

  insert into public.notifications (user_id, type, body, metadata)
  values (
    v_requester, 'arrival_window_confirmed',
    format('Expected arrival for "%s": around %s.', coalesce(v_title, 'confirmed work'), v_when),
    jsonb_strip_nulls(jsonb_build_object('job_id', p_job_id, 'booking_id', p_booking_id, 'work_schedule_id', v_row.id))
  );
  return v_row;
end;
$function$;

commit;
