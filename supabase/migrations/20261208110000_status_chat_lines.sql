-- Tester feedback: completing or cancelling left no trace in the chat, and the
-- cancellation reason wasn't shown afterwards. Post a status line, like the
-- booking steps already do (20261201130000):
--   jobs (only once an offer was accepted, so there's a chat between two people)
--     completed  → from the provider:  "Job marked complete ✓"
--     cancelled  → from the requester: "Cancelled this job. Reason: …"
--   bookings
--     withdrawn               → from the requester: "Withdrew this booking request. Reason: …"
--     cancellation_requested  → from the requester: "Asked to cancel this booking. Reason: …"
--     cancelled (after a request) → from the provider: "Confirmed the cancellation."
--     declined                → from the provider:  "Declined this booking request."
-- The app and website show these as "<name> cancelled this job. Reason: …"
-- (shared/chatEvents.ts). Each status already has its own notification, so
-- these lines never also send a generic "New message".

begin;

create or replace function public.status_chat_line_reason(p_reason text, p_note text)
returns text language sql immutable set search_path = public as $$
  select coalesce(' Reason: ' || rtrim(nullif(btrim(coalesce(p_reason, '')), ''), '.') || '.', '')
      || coalesce(E'\n' || nullif(btrim(coalesce(p_note, '')), ''), '')
$$;

-- Job chat lines that are not typed messages (no "New message" notice).
create or replace function public.is_job_event_line(p_content text)
returns boolean language sql immutable set search_path = public as $$
  select coalesce(p_content, '') like 'Confirmed: I''ll be there around %'
      or coalesce(p_content, '') in ('Payment all taken care of ✓', 'Payment marked as not sorted yet', 'Job marked complete ✓')
      or coalesce(p_content, '') like 'Cancelled this job.%'
$$;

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
$$;

create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_title text;
begin
  if new.job_id is not null and public.is_job_event_line(new.content) then
    return new;
  end if;
  select full_name into v_name from profiles where id = new.sender_id;
  if new.service_id is not null then
    select title into v_title from services where id = new.service_id;
    insert into notifications (user_id, type, body, metadata)
    values (
      new.receiver_id,
      'new_message',
      format('New message from %s about "%s"', coalesce(v_name, 'someone'), coalesce(v_title, 'a listing')),
      jsonb_build_object('service_id', new.service_id, 'sender_id', new.sender_id)
    );
  else
    select title into v_title from jobs where id = new.job_id;
    insert into notifications (user_id, type, body, metadata)
    values (
      new.receiver_id,
      'new_message',
      format('New message from %s about "%s"', coalesce(v_name, 'someone'), coalesce(v_title, 'a job')),
      jsonb_build_object('job_id', new.job_id, 'sender_id', new.sender_id)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

create or replace function public.post_job_status_chat_line()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_provider uuid;
begin
  if old.status not in ('accepted', 'in_progress', 'awaiting_completion') then return new; end if;
  select provider_id into v_provider from public.bids where job_id = new.id and status = 'accepted' limit 1;
  if v_provider is null or new.requester_id is null then return new; end if;
  if new.status = 'completed' then
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (new.id, v_provider, new.requester_id, 'Job marked complete ✓');
  elsif new.status = 'cancelled' then
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (new.id, new.requester_id, v_provider,
      'Cancelled this job.' || public.status_chat_line_reason(new.cancellation_reason, new.cancellation_note));
  end if;
  return new;
exception when others then
  -- Never block completing or cancelling over the chat line.
  return new;
end;
$$;
revoke all on function public.post_job_status_chat_line() from public, anon, authenticated;

drop trigger if exists jobs_status_chat_line on public.jobs;
create trigger jobs_status_chat_line
  after update of status on public.jobs
  for each row
  when (new.status in ('completed', 'cancelled') and old.status is distinct from new.status)
  execute function public.post_job_status_chat_line();

create or replace function public.post_booking_status_chat_line()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.provider_id is null or new.requester_id is null then return new; end if;
  if new.status = 'withdrawn' then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (new.id, new.requester_id, new.provider_id,
      'Withdrew this booking request.' || public.status_chat_line_reason(new.cancellation_reason, new.cancellation_note));
  elsif new.status = 'cancellation_requested' then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (new.id, new.requester_id, new.provider_id,
      'Asked to cancel this booking.' || public.status_chat_line_reason(new.cancellation_reason, new.cancellation_note));
  elsif new.status = 'cancelled' and old.status = 'cancellation_requested' then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (new.id, new.provider_id, new.requester_id, 'Confirmed the cancellation.');
  elsif new.status = 'declined' then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (new.id, new.provider_id, new.requester_id,
      'Declined this booking request.' || public.status_chat_line_reason(new.cancellation_reason, new.cancellation_note));
  end if;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.post_booking_status_chat_line() from public, anon, authenticated;

drop trigger if exists bookings_status_chat_line on public.bookings;
create trigger bookings_status_chat_line
  after update of status on public.bookings
  for each row
  when (new.status in ('withdrawn', 'cancellation_requested', 'cancelled', 'declined') and old.status is distinct from new.status)
  execute function public.post_booking_status_chat_line();

commit;
