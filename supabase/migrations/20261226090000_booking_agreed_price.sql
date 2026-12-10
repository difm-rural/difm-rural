-- E2E test (Dec 2026, Pat offering -> Rita booking): a booking only showed the
-- calculated estimate, with nowhere to record the price the two people
-- actually agreed. Add an agreed price on the booking:
--
--   * amount (NZD), an optional note ("what's included", up to 300 chars) and
--     materials included yes / no;
--   * set or changed by either person on the booking, once it is confirmed
--     (confirmed / in progress / completed), only through
--     set_booking_agreed_price; nobody writes the columns directly;
--   * every change writes booking_history (event 'agreed_price_set', actor,
--     time, detail = old and new values), a chat status line from the actor
--     and an 'agreed_price_set' notice (in-app + push) to the other person.
--
-- The estimate (total_amount / pricing_snapshot) is never changed: it stays as
-- the "Original estimate" under the agreed price. Rural Connections still
-- doesn't take payments; this is a shared record of what was agreed.
-- Depends on 20261225090000 (booking_history).

begin;

-- ── 1. Columns ────────────────────────────────────────────────────────────
alter table public.bookings add column if not exists agreed_price numeric(10, 2);
alter table public.bookings add column if not exists agreed_price_note text;
alter table public.bookings add column if not exists agreed_price_materials_included boolean;
alter table public.bookings add column if not exists agreed_price_set_by uuid references public.profiles(id) on delete set null;
alter table public.bookings add column if not exists agreed_price_set_at timestamptz;

-- ── 2. History event ──────────────────────────────────────────────────────
alter table public.booking_history drop constraint if exists booking_history_event_check;
alter table public.booking_history add constraint booking_history_event_check
  check (event in ('payment_received', 'payment_received_undone', 'agreed_price_set'));

-- ── 3. Only through the function ──────────────────────────────────────────
create or replace function public.guard_booking_agreed_price()
returns trigger language plpgsql set search_path = public as $$
begin
  if (new.agreed_price is distinct from old.agreed_price
      or new.agreed_price_note is distinct from old.agreed_price_note
      or new.agreed_price_materials_included is distinct from old.agreed_price_materials_included
      or new.agreed_price_set_by is distinct from old.agreed_price_set_by
      or new.agreed_price_set_at is distinct from old.agreed_price_set_at)
     and coalesce(current_setting('app.booking_agreed_price', true), '') <> '1' then
    raise exception 'Use "Agreed price" to change this';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_booking_agreed_price() from public, anon, authenticated;

drop trigger if exists bookings_guard_agreed_price on public.bookings;
create trigger bookings_guard_agreed_price before update on public.bookings
  for each row execute function public.guard_booking_agreed_price();

-- A new booking starts with no agreed price.
create or replace function public.clear_booking_agreed_price_on_insert()
returns trigger language plpgsql set search_path = public as $$
begin
  new.agreed_price := null; new.agreed_price_note := null; new.agreed_price_materials_included := null;
  new.agreed_price_set_by := null; new.agreed_price_set_at := null;
  return new;
end;
$$;
revoke all on function public.clear_booking_agreed_price_on_insert() from public, anon, authenticated;
drop trigger if exists bookings_clear_agreed_price on public.bookings;
create trigger bookings_clear_agreed_price before insert on public.bookings
  for each row execute function public.clear_booking_agreed_price_on_insert();

-- ── 4. Status lines (no "New message") ────────────────────────────────────
-- Everything from 20261225090000, plus the agreed-price lines.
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
      or coalesce(p_content, '') in ('Payment marked received ✓', 'Payment received undone')
      or coalesce(p_content, '') like 'Agreed price set: $%'
      or coalesce(p_content, '') like 'Agreed price changed: $%'
$$;

-- "$450" or "$450.50"
create or replace function public.nz_money_text(p_amount numeric)
returns text language sql immutable set search_path = public as $$
  select '$' || case when p_amount = trunc(p_amount) then to_char(p_amount, 'FM999G999G990')
                     else to_char(p_amount, 'FM999G999G990D00') end
$$;

-- ── 5. Set / change ───────────────────────────────────────────────────────
create or replace function public.set_booking_agreed_price(
  p_booking uuid, p_amount numeric, p_note text default null, p_materials_included boolean default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_b public.bookings%rowtype;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
  v_amount numeric(10, 2) := round(p_amount, 2);
  v_other uuid;
  v_name text;
  v_title text;
  v_materials text;
  v_line text;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found or v_actor is null or v_actor not in (v_b.requester_id, v_b.provider_id) then
    raise exception 'Only the two people on this booking can set its agreed price.';
  end if;
  if v_b.status not in ('confirmed', 'in_progress', 'completed') then
    raise exception 'The agreed price can be set once the booking is confirmed.';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount >= 1000000 then
    raise exception 'Enter the agreed price in dollars.';
  end if;

  if v_b.agreed_price is not distinct from v_amount
     and v_b.agreed_price_note is not distinct from v_note
     and v_b.agreed_price_materials_included is not distinct from p_materials_included then
    return;
  end if;

  v_other := case when v_actor = v_b.requester_id then v_b.provider_id else v_b.requester_id end;
  v_name := coalesce(public.profile_display_name(v_actor), 'The other person');
  v_title := coalesce(public.booking_display_title(v_b.id), 'your booking');
  v_materials := case p_materials_included when true then ' (materials included)' when false then ' (materials extra)' else '' end;

  perform set_config('app.booking_agreed_price', '1', true);
  update public.bookings
     set agreed_price = v_amount, agreed_price_note = v_note, agreed_price_materials_included = p_materials_included,
         agreed_price_set_by = v_actor, agreed_price_set_at = now()
   where id = v_b.id;
  perform set_config('app.booking_agreed_price', '', true);

  insert into public.booking_history (booking_id, actor_id, event, detail)
  values (v_b.id, v_actor, 'agreed_price_set', jsonb_build_object(
    'old', case when v_b.agreed_price is null then null else jsonb_build_object(
      'amount', v_b.agreed_price, 'note', v_b.agreed_price_note, 'materials_included', v_b.agreed_price_materials_included) end,
    'new', jsonb_build_object('amount', v_amount, 'note', v_note, 'materials_included', p_materials_included)));

  v_line := case when v_b.agreed_price is null
      then 'Agreed price set: ' || public.nz_money_text(v_amount)
      else 'Agreed price changed: ' || public.nz_money_text(v_b.agreed_price) || ' → ' || public.nz_money_text(v_amount) end
    || ' NZD' || v_materials || '.' || coalesce(E'\n' || v_note, '');
  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_actor, v_other, v_line);

  insert into public.notifications (user_id, type, body, metadata)
  values (v_other, 'agreed_price_set',
    case when v_b.agreed_price is null
      then format('%s set the agreed price for "%s": %s NZD%s.', v_name, v_title, public.nz_money_text(v_amount), v_materials)
      else format('%s changed the agreed price for "%s": %s → %s NZD%s.', v_name, v_title,
        public.nz_money_text(v_b.agreed_price), public.nz_money_text(v_amount), v_materials) end,
    jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id, 'sender_id', v_actor));
end;
$$;
revoke all on function public.set_booking_agreed_price(uuid, numeric, text, boolean) from public, anon;
grant execute on function public.set_booking_agreed_price(uuid, numeric, text, boolean) to authenticated;

commit;
