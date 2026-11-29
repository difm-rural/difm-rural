-- Paid-in-advance bookings (listing payment_timing = 'upfront'): before
-- confirming, the provider sends how to pay (usually a bank account) into the
-- booking chat; the requester can tap "I've paid"; the provider then confirms
-- with a delivery date and a rough time of day (morning / lunch / afternoon).
-- The provider decides when to confirm (most wait to see the money arrive;
-- someone who knows the requester may confirm straight away), so confirming
-- does not require "I've paid". Rural Connections never handles the payment.
--
-- New booking columns, settable only through the three functions below:
--   payment_method, payment_details_sent_at, payment_message_id  (provider sent details)
--   requester_paid_at                                          (requester said paid)
--   delivery_date, delivery_window                             (set on confirming)
-- scheduled_date stays the requester's original request.
begin;

alter table public.bookings
  add column if not exists payment_method text,
  add column if not exists payment_details_sent_at timestamptz,
  add column if not exists payment_message_id uuid,
  add column if not exists requester_paid_at timestamptz,
  add column if not exists delivery_date date,
  add column if not exists delivery_window text;

alter table public.bookings drop constraint if exists bookings_delivery_window_check;
alter table public.bookings add constraint bookings_delivery_window_check
  check (delivery_window is null or delivery_window in ('morning', 'lunch', 'afternoon'));
alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings add constraint bookings_payment_method_check
  check (payment_method is null or payment_method in ('bank_transfer', 'cash', 'other'));

-- Chat lines written by these steps (also used by shared/chatEvents.ts, which
-- shows them as status lines rather than ordinary bubbles).
create or replace function public.is_booking_payment_event(p_content text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_content, '') like 'Payment details for this booking:%'
      or coalesce(p_content, '') = 'I''ve paid ✓'
      or coalesce(p_content, '') like 'Booking confirmed: delivery %'
$$;

CREATE OR REPLACE FUNCTION public.enforce_booking_update_rules()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  actor uuid := auth.uid();
  is_provider boolean;
  is_requester boolean;
  status_changed boolean := new.status is distinct from old.status;
  transition_ok boolean := false;
begin
  -- Service-role / SQL-editor sessions are not subject to these rules.
  if actor is null then
    return new;
  end if;

  is_provider  := actor = old.provider_id;
  is_requester := actor = old.requester_id;

  -- Old app builds still send awaiting_completion; complete immediately.
  if is_provider and old.status in ('confirmed', 'in_progress') and new.status = 'awaiting_completion' then
    new.status := 'completed';
    status_changed := true;
  end if;

  -- Fixed at creation time, nobody may change them.
  if new.service_id     is distinct from old.service_id
     or new.requester_id is distinct from old.requester_id
     or new.provider_id  is distinct from old.provider_id
     or new.created_at   is distinct from old.created_at
     or new.payment_timing is distinct from old.payment_timing
     or new.quantity      is distinct from old.quantity
     or new.scheduled_date is distinct from old.scheduled_date
     or new.location_name  is distinct from old.location_name
     or new.latitude       is distinct from old.latitude
     or new.longitude      is distinct from old.longitude
     or new.location_note  is distinct from old.location_note
     or new.notes          is distinct from old.notes
  then
    raise exception 'This booking field cannot be changed after creation';
  end if;

  -- Paid-in-advance fields: only through send_booking_payment_details,
  -- mark_booking_paid and confirm_upfront_booking (which set this flag).
  if (new.payment_method          is distinct from old.payment_method
      or new.payment_details_sent_at is distinct from old.payment_details_sent_at
      or new.payment_message_id   is distinct from old.payment_message_id
      or new.requester_paid_at    is distinct from old.requester_paid_at
      or new.delivery_date        is distinct from old.delivery_date
      or new.delivery_window      is distinct from old.delivery_window)
     and coalesce(current_setting('app.booking_payment_step', true), '') <> '1'
  then
    raise exception 'Use the booking payment steps to change these details';
  end if;

  -- Quote and money fields: only the provider, and only while sending a quote.
  if new.quote_amount   is distinct from old.quote_amount
     or new.quote_notes   is distinct from old.quote_notes
     or new.quote_sent_at is distinct from old.quote_sent_at
     or new.total_amount  is distinct from old.total_amount
  then
    if not (is_provider and new.status = 'quote_sent') then
      raise exception 'Quote and amount fields can only be set by the provider when sending a quote';
    end if;
  end if;

  -- Quote acceptance: only the requester, only when accepting a sent quote.
  if new.quote_accepted_at is distinct from old.quote_accepted_at then
    if not (is_requester and old.status = 'quote_sent' and new.status = 'confirmed') then
      raise exception 'Only the requester can accept a quote';
    end if;
  end if;

  -- Cancellation details: only the requester, only while cancelling.
  if new.cancellation_reason is distinct from old.cancellation_reason
     or new.cancellation_note is distinct from old.cancellation_note
  then
    if not (is_requester and new.status in ('withdrawn', 'cancellation_requested')) then
      raise exception 'Cancellation details can only be set by the requester when cancelling';
    end if;
  end if;

  -- Archiving: only the provider, on finished bookings, without a status change.
  if new.provider_archive_at is distinct from old.provider_archive_at then
    if not (is_provider and not status_changed and old.status in ('withdrawn', 'cancelled')) then
      raise exception 'Only the provider can archive a withdrawn or cancelled booking';
    end if;
  end if;

  if status_changed then
    if is_provider then
      transition_ok :=
           (old.status = 'pending'                and new.status in ('confirmed', 'declined', 'cancelled', 'quote_sent'))
        or (old.status = 'quote_sent'             and new.status in ('declined', 'cancelled'))
        or (old.status = 'confirmed'              and new.status in ('in_progress', 'completed', 'quote_sent'))
        or (old.status in ('in_progress', 'awaiting_completion') and new.status = 'completed')
        or (old.status = 'cancellation_requested' and new.status = 'cancelled');
    end if;

    if not transition_ok and is_requester then
      transition_ok :=
           (old.status in ('pending', 'quote_sent') and new.status = 'withdrawn')
        or (old.status = 'quote_sent'               and new.status = 'confirmed')
        or (old.status in ('confirmed', 'in_progress', 'awaiting_completion') and new.status = 'cancellation_requested')
        or (old.status = 'awaiting_completion'      and new.status = 'completed');
    end if;

    if not transition_ok then
      raise exception 'Booking status cannot change from % to % for this user', old.status, new.status;
    end if;
  end if;

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.notify_new_booking_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_name  text;
  v_title text;
begin
  -- Lines posted by the paid-in-advance booking steps carry their own
  -- notification (booking_payment_requested / booking_payment_sent /
  -- booking_confirmed); don't add a generic "New message" for them too.
  if public.is_booking_payment_event(new.content) then
    return new;
  end if;
  select full_name into v_name from profiles where id = new.sender_id;
  select s.title into v_title
    from bookings b
    join services s on s.id = b.service_id
   where b.id = new.booking_id;
  insert into notifications (user_id, type, body, metadata)
  values (
    new.receiver_id,
    'new_message',
    format('New message from %s about "%s"', coalesce(v_name, 'someone'), coalesce(v_title, 'a booking')),
    jsonb_build_object('booking_id', new.booking_id, 'sender_id', new.sender_id)
  );
  return new;
exception when others then
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.enqueue_notification_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_transactional boolean := true;
  v_messages boolean := true;
  v_opportunity_email boolean := false;
  v_interest_email boolean := false;
  v_interest_frequency text;
  v_send_at timestamptz := now();
begin
  if new.type not in (
    'new_bid', 'new_booking', 'new_job_invite', 'new_question',
    'question_answered', 'bid_accepted', 'job_cancelled', 'job_ready',
    'job_completed', 'service_quote_sent', 'service_quote_accepted',
    'booking_confirmed', 'booking_declined', 'booking_cancelled',
    'service_booking_withdrawn', 'booking_ready', 'booking_completed',
    'booking_cancellation_requested', 'new_message',
    'opportunity_match', 'opportunity_digest',
    'saved_interest_match', 'saved_interest_digest',
    'booking_payment_requested', 'booking_payment_sent'
  ) then return new; end if;

  select p.email_transactional, p.email_messages, p.opportunity_email
    into v_transactional, v_messages, v_opportunity_email
    from public.user_preferences p where p.user_id = new.user_id;

  if new.type in ('saved_interest_match', 'saved_interest_digest') then
    select i.email_enabled, i.frequency
      into v_interest_email, v_interest_frequency
      from public.saved_interests i
     where i.id = (new.metadata->>'saved_interest_id')::uuid
       and i.user_id = new.user_id and i.active;
    if not coalesce(v_interest_email, false)
       or v_interest_frequency <> (case when new.type = 'saved_interest_match' then 'instant' else 'daily' end)
    then return new; end if;
  elsif new.type in ('opportunity_match', 'opportunity_digest') then
    if not coalesce(v_opportunity_email, false) then return new; end if;
  elsif new.type = 'new_message' then
    if not coalesce(v_messages, true) then return new; end if;
    v_send_at := now() + interval '20 minutes';
  elsif not coalesce(v_transactional, true) then
    return new;
  end if;

  insert into public.email_outbox (user_id, notification_id, email_type, scheduled_for)
  values (new.user_id, new.id, new.type, v_send_at)
  on conflict (notification_id) do nothing;
  return new;
exception when others then
  raise warning 'Could not enqueue notification email %: %', new.id, sqlerrm;
  return new;
end;
$function$;

-- Step 1 (provider): send how to pay. Posts the details into the booking chat
-- and notifies the requester. Only for a pending, paid-in-advance booking.
-- Can be sent again (e.g. corrected details); the latest is recorded.
create or replace function public.send_booking_payment_details(p_booking uuid, p_method text, p_details text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
  v_title text;
  v_name text;
  v_details text := left(btrim(coalesce(p_details, '')), 1000);
  v_msg uuid;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found or v_b.provider_id is distinct from auth.uid() then
    raise exception 'Only the provider can send payment details.';
  end if;
  if v_b.status <> 'pending' or coalesce(v_b.pricing_snapshot->>'payment_timing', v_b.payment_timing) is distinct from 'upfront' then
    raise exception 'This booking is not waiting for payment details.';
  end if;
  if p_method not in ('bank_transfer', 'cash', 'other') then
    raise exception 'Choose how you would like to be paid.';
  end if;
  if v_details = '' then
    raise exception 'Add your payment details.';
  end if;

  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_b.provider_id, v_b.requester_id, 'Payment details for this booking:' || E'\n' || v_details)
  returning id into v_msg;

  perform set_config('app.booking_payment_step', '1', true);
  update public.bookings
     set payment_method = p_method, payment_details_sent_at = now(), payment_message_id = v_msg,
         requester_paid_at = null
   where id = v_b.id;
  perform set_config('app.booking_payment_step', '', true);

  select s.title into v_title from public.services s where s.id = v_b.service_id;
  select nullif(split_part(trim(coalesce(full_name, '')), ' ', 1), '') into v_name from public.profiles where id = v_b.provider_id;
  insert into public.notifications (user_id, type, body, metadata)
  values (v_b.requester_id, 'booking_payment_requested',
    format('%s accepted your request for "%s" and sent payment details. Pay them, then let them know.', coalesce(v_name, 'The provider'), coalesce(v_title, 'your booking')),
    jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id));
  return v_msg;
end;
$$;

-- Step 2 (requester, optional): "I've paid". Posts the line into the chat and
-- tells the provider to check their bank. Doesn't confirm anything.
create or replace function public.mark_booking_paid(p_booking uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
  v_title text;
  v_name text;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found or v_b.requester_id is distinct from auth.uid() then
    raise exception 'Only the requester can mark this as paid.';
  end if;
  if v_b.status <> 'pending' or v_b.payment_details_sent_at is null then
    raise exception 'There are no payment details for this booking yet.';
  end if;
  if v_b.requester_paid_at is not null then
    return;
  end if;

  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_b.requester_id, v_b.provider_id, 'I''ve paid ✓');

  perform set_config('app.booking_payment_step', '1', true);
  update public.bookings set requester_paid_at = now() where id = v_b.id;
  perform set_config('app.booking_payment_step', '', true);

  select s.title into v_title from public.services s where s.id = v_b.service_id;
  select nullif(split_part(trim(coalesce(full_name, '')), ' ', 1), '') into v_name from public.profiles where id = v_b.requester_id;
  insert into public.notifications (user_id, type, body, metadata)
  values (v_b.provider_id, 'booking_payment_sent',
    format('%s says they''ve paid for "%s". Check your account, then confirm the booking.', coalesce(v_name, 'The requester'), coalesce(v_title, 'the booking')),
    jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id));
end;
$$;

-- Step 3 (provider): confirm with a delivery date and a rough time of day.
-- The provider decides when (no "I've paid" needed). The status change sends
-- the usual booking_confirmed notification; the chat gets the delivery line.
create or replace function public.confirm_upfront_booking(p_booking uuid, p_date date, p_window text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
  v_label text;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found or v_b.provider_id is distinct from auth.uid() then
    raise exception 'Only the provider can confirm this booking.';
  end if;
  if v_b.status <> 'pending' or v_b.payment_details_sent_at is null then
    raise exception 'Send your payment details before confirming.';
  end if;
  if p_window not in ('morning', 'lunch', 'afternoon') then
    raise exception 'Choose morning, lunch or afternoon.';
  end if;
  if p_date is null or p_date < (now() at time zone 'Pacific/Auckland')::date then
    raise exception 'Choose a delivery date from today on.';
  end if;

  perform set_config('app.booking_payment_step', '1', true);
  update public.bookings
     set status = 'confirmed', delivery_date = p_date, delivery_window = p_window
   where id = v_b.id;
  perform set_config('app.booking_payment_step', '', true);

  v_label := case p_window when 'morning' then 'morning' when 'lunch' then 'around lunch' else 'afternoon' end;
  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_b.provider_id, v_b.requester_id,
    format('Booking confirmed: delivery %s, %s (estimate).', to_char(p_date, 'Dy FMDD Mon'), v_label));
end;
$$;

revoke all on function public.send_booking_payment_details(uuid, text, text) from public, anon;
revoke all on function public.mark_booking_paid(uuid) from public, anon;
revoke all on function public.confirm_upfront_booking(uuid, date, text) from public, anon;
grant execute on function public.send_booking_payment_details(uuid, text, text) to authenticated;
grant execute on function public.mark_booking_paid(uuid) to authenticated;
grant execute on function public.confirm_upfront_booking(uuid, date, text) to authenticated;

commit;
