-- Water test 3: completing a booking left no trace in the chat, unlike the
-- other booking steps. When a booking becomes completed, post a status line
-- from the provider ("Booking marked complete ✓"; the app and website show it
-- as "Pat marked the booking complete ✓"). Like the paid-in-advance step lines,
-- it carries its own notification (booking_completed), so it doesn't also send
-- a generic "New message".
begin;

create or replace function public.is_booking_payment_event(p_content text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_content, '') like 'Payment details for this booking:%'
      or coalesce(p_content, '') = 'I''ve paid ✓'
      or coalesce(p_content, '') like 'Booking confirmed: delivery %'
      or coalesce(p_content, '') = 'Booking marked complete ✓'
$$;

create or replace function public.post_booking_completed_chat_line()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed'
     and new.provider_id is not null and new.requester_id is not null then
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (new.id, new.provider_id, new.requester_id, 'Booking marked complete ✓');
  end if;
  return new;
exception when others then
  -- Never block completing a booking over the chat line.
  return new;
end;
$$;
revoke all on function public.post_booking_completed_chat_line() from public, anon, authenticated;

drop trigger if exists bookings_completed_chat_line on public.bookings;
create trigger bookings_completed_chat_line
  after update of status on public.bookings
  for each row
  when (new.status = 'completed' and old.status is distinct from 'completed')
  execute function public.post_booking_completed_chat_line();

commit;
