-- Paid-in-advance bookings: the "booking confirmed" notification (and its
-- email) now names the delivery day and slot, e.g. 'Pat confirmed "Water
-- delivery" for delivery Tue 1 Dec, morning (estimate).' Otherwise the same
-- confirm_upfront_booking as 20261130090000_upfront_booking_payment.sql.
create or replace function public.confirm_upfront_booking(p_booking uuid, p_date date, p_window text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
  v_label text;
  v_title text;
  v_name text;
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

  -- The status change above wrote the usual "has been confirmed" notification
  -- (notify_booking_status_change); add the delivery day and slot to it. Its
  -- email reads the notification body when it's sent, so that says it too.
  select s.title into v_title from public.services s where s.id = v_b.service_id;
  select nullif(split_part(trim(coalesce(full_name, '')), ' ', 1), '') into v_name from public.profiles where id = v_b.provider_id;
  update public.notifications n
     set body = format('%s confirmed "%s" for delivery %s, %s (estimate).',
       coalesce(v_name, 'The provider'), coalesce(v_title, 'your booking'), to_char(p_date, 'Dy FMDD Mon'), v_label)
   where n.id = (
     select id from public.notifications
      where user_id = v_b.requester_id and type = 'booking_confirmed'
        and metadata->>'booking_id' = v_b.id::text
      order by created_at desc limit 1);
end;
$$;
