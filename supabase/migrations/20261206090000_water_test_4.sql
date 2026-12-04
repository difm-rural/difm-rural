-- Water test 4: booking / review / notification polish.
--
-- 1. Booking option snapshot: bookings.option_label / option_price, fixed at
--    creation. Booking notifications and the confirm chat line name the work as
--    "<listing title> — <option label>" (booking_display_title).
-- 2. Names: booking notifications use the person's full display name
--    (profile_display_name) instead of the first name.
-- 3. Blind reviews: a review is hidden from everyone but its author until the
--    other party has reviewed too, or 14 days after the work was completed
--    (bookings.completed_at / jobs.completed_at). Enforced by the select policy.
-- 4. "Scheduled for <Dy D Mon>, <window> (estimate)" replaces "delivery ..." in
--    the confirm chat line and notification.
-- 5. "Payment received" on a job notifies the requester (type payment_received;
--    in-app only: send-push skips it).
-- 6. "I've paid" can be undone (unmark_booking_paid), with a chat line.
-- 7. The property network prompt is suppressed for 30 days per member once it
--    has been shown and dismissed or ignored (property_network_prompt_state).


-- ── Helpers ───────────────────────────────────────────────────────────────
-- The name people chose to show (full name, else display name), or null.
create or replace function public.profile_display_name(p_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(btrim(full_name), ''), nullif(btrim(display_name), ''))
    from public.profiles where id = p_id
$$;
revoke all on function public.profile_display_name(uuid) from public, anon, authenticated;

-- ── 1. Option snapshot ────────────────────────────────────────────────────
alter table public.bookings
  add column if not exists option_label text,
  add column if not exists option_price numeric;
alter table public.bookings drop constraint if exists bookings_option_label_check;
alter table public.bookings add constraint bookings_option_label_check
  check (option_label is null or (option_label = btrim(option_label) and char_length(option_label) between 1 and 120));
alter table public.bookings drop constraint if exists bookings_option_price_check;
alter table public.bookings add constraint bookings_option_price_check
  check (option_price is null or option_price >= 0);

-- Existing bookings: take the option from the pricing snapshot where there is one.
update public.bookings
   set option_label = nullif(btrim(left(pricing_snapshot->>'option_label', 120)), ''),
       option_price = case when jsonb_typeof(pricing_snapshot->'rate') = 'number' and (pricing_snapshot->>'rate')::numeric >= 0
                           then (pricing_snapshot->>'rate')::numeric end
 where pricing_snapshot is not null and option_label is null and option_price is null;

-- New bookings: the client sends option_label / option_price; a pricing
-- snapshot fills any gap. Both are fixed after creation.
create or replace function public.booking_option_snapshot()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    new.option_label := nullif(btrim(left(coalesce(new.option_label, new.pricing_snapshot->>'option_label'), 120)), '');
    if new.option_price is null and jsonb_typeof(new.pricing_snapshot->'rate') = 'number' then
      new.option_price := (new.pricing_snapshot->>'rate')::numeric;
    end if;
    return new;
  end if;
  if new.option_label is distinct from old.option_label or new.option_price is distinct from old.option_price then
    raise exception 'This booking field cannot be changed after creation';
  end if;
  return new;
end;
$$;
revoke all on function public.booking_option_snapshot() from public, anon, authenticated;

drop trigger if exists bookings_option_snapshot on public.bookings;
create trigger bookings_option_snapshot
  before insert or update of option_label, option_price on public.bookings
  for each row execute function public.booking_option_snapshot();

-- "<listing title> — <option label>", or the title alone.
create or replace function public.booking_display_title(p_booking uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(s.title, 'your booking') || coalesce(' — ' || b.option_label, '')
    from public.bookings b
    left join public.services s on s.id = b.service_id
   where b.id = p_booking
$$;
revoke all on function public.booking_display_title(uuid) from public, anon, authenticated;

-- Public reviews page "For:" line (20261130120000), now with the option.
create or replace function public.booking_review_titles(p_booking_ids uuid[])
returns table (booking_id uuid, title text)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, s.title || coalesce(' — ' || b.option_label, '')
    from public.bookings b
    join public.services s on s.id = b.service_id
   where b.id = any(p_booking_ids)
     and s.is_active and s.closed_at is null
     and exists (select 1 from public.reviews r where r.booking_id = b.id)
$$;
revoke all on function public.booking_review_titles(uuid[]) from public, anon;
grant execute on function public.booking_review_titles(uuid[]) to authenticated;

-- ── 1+2. Booking notifications: option in the title, full names ───────────
create or replace function public.notify_booking_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := public.booking_display_title(new.id);
  v_quote boolean;
  v_name text := coalesce(public.profile_display_name(new.requester_id), 'Someone');
begin
  select pricing_type = 'quote_required' into v_quote from services where id = new.service_id;
  insert into notifications (user_id, type, body, metadata)
  values (
    new.provider_id,
    'new_booking',
    case when coalesce(v_quote, false)
      then format('%s requested a quote for "%s". Review and send a quote.', v_name, v_title)
      else format('%s sent a booking request for "%s". Confirm or decline.', v_name, v_title)
    end,
    jsonb_build_object('booking_id', new.id, 'service_id', new.service_id)
  );
  return new;
exception when others then
  return new;
end;
$$;

create or replace function public.notify_booking_status_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_title text;
  v_provider_name text;
  v_requester_name text;
begin
  if new.status = old.status then
    return new;
  end if;

  v_title := coalesce(public.booking_display_title(new.id), 'your service booking');
  v_provider_name := public.profile_display_name(new.provider_id);
  v_requester_name := public.profile_display_name(new.requester_id);

  if new.status = 'quote_sent' then
    insert into notifications (user_id, type, body, metadata)
    values (new.requester_id, 'service_quote_sent',
      format('%s sent a quote for "%s".', coalesce(v_provider_name, 'The provider'), v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'confirmed' and old.status = 'quote_sent' then
    insert into notifications (user_id, type, body, metadata)
    values (new.provider_id, 'service_quote_accepted',
      format('%s accepted your quote for "%s".', coalesce(v_requester_name, 'The requester'), v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'confirmed' and old.status = 'pending' then
    insert into notifications (user_id, type, body, metadata)
    values (new.requester_id, 'booking_confirmed',
      format('Your booking for "%s" has been confirmed by %s.', v_title, coalesce(v_provider_name, 'the provider')),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status in ('declined', 'cancelled') and old.status in ('pending', 'quote_sent') then
    insert into notifications (user_id, type, body, metadata)
    values (new.requester_id, 'booking_declined',
      format('Your booking request for "%s" was declined.', v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'cancelled' and old.status = 'cancellation_requested' then
    insert into notifications (user_id, type, body, metadata)
    values (new.requester_id, 'booking_cancelled',
      format('Your cancellation of "%s" has been confirmed.', v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'withdrawn' then
    insert into notifications (user_id, type, body, metadata)
    values (new.provider_id, 'service_booking_withdrawn',
      format('%s withdrew their request for "%s".', coalesce(v_requester_name, 'The requester'), v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'completed' then
    insert into notifications (user_id, type, body, metadata)
    values (new.requester_id, 'booking_completed',
      format('%s marked "%s" complete. Leave a review of your experience.', coalesce(v_provider_name, 'Someone'), v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id)),
      (new.provider_id, 'booking_completed',
      format('"%s" is complete. You can review %s.', v_title, coalesce(v_requester_name, 'them')),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));

  elsif new.status = 'cancellation_requested' then
    insert into notifications (user_id, type, body, metadata)
    values (new.provider_id, 'booking_cancellation_requested',
      format('%s has asked to cancel "%s". Please confirm.', coalesce(v_requester_name, 'Someone'), v_title),
      jsonb_build_object('booking_id', new.id, 'service_id', new.service_id));
  end if;

  return new;
exception when others then
  return new;
end;
$$;

-- Chat status lines (shared/chatEvents.ts shows them as status lines). The
-- undo line is left out on purpose: it sends the usual "New message", so the
-- provider hears that the earlier "I've paid" was taken back.
create or replace function public.is_booking_payment_event(p_content text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select coalesce(p_content, '') like 'Payment details for this booking:%'
      or coalesce(p_content, '') = 'I''ve paid ✓'
      or coalesce(p_content, '') like 'Booking confirmed: delivery %'
      or coalesce(p_content, '') like 'Booking confirmed: % Scheduled for %'
      or coalesce(p_content, '') = 'Booking marked complete ✓'
$$;

create or replace function public.notify_new_booking_message()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if public.is_booking_payment_event(new.content) then
    return new;
  end if;
  insert into notifications (user_id, type, body, metadata)
  values (
    new.receiver_id,
    'new_message',
    format('New message from %s about "%s"',
      coalesce(public.profile_display_name(new.sender_id), 'someone'),
      coalesce(public.booking_display_title(new.booking_id), 'a booking')),
    jsonb_build_object('booking_id', new.booking_id, 'sender_id', new.sender_id)
  );
  return new;
exception when others then
  return new;
end;
$$;

-- Paid-in-advance steps (20261130090000 / 20261130150000), same rules, with
-- the option title and full names.
create or replace function public.send_booking_payment_details(p_booking uuid, p_method text, p_details text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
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

  insert into public.notifications (user_id, type, body, metadata)
  values (v_b.requester_id, 'booking_payment_requested',
    format('%s accepted your request for "%s" and sent payment details. Pay them, then let them know.',
      coalesce(public.profile_display_name(v_b.provider_id), 'The provider'), public.booking_display_title(v_b.id)),
    jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id));
  return v_msg;
end;
$$;

create or replace function public.mark_booking_paid(p_booking uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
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

  insert into public.notifications (user_id, type, body, metadata)
  values (v_b.provider_id, 'booking_payment_sent',
    format('%s says they''ve paid for "%s". Check your account, then confirm the booking.',
      coalesce(public.profile_display_name(v_b.requester_id), 'The requester'), public.booking_display_title(v_b.id)),
    jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id));
end;
$$;

-- 6. Undo "I've paid": back to waiting for payment, with a chat line
--    ("<name> undid 'I've paid'" in the app and website). The provider's
--    unread "says they've paid" notification is withdrawn.
create or replace function public.unmark_booking_paid(p_booking uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_b public.bookings%rowtype;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found or v_b.requester_id is distinct from auth.uid() then
    raise exception 'Only the requester can undo this.';
  end if;
  if v_b.status <> 'pending' then
    raise exception 'This booking has already been confirmed, so it can''t be undone here. Message them instead.';
  end if;
  if v_b.requester_paid_at is null then
    return;
  end if;

  perform set_config('app.booking_payment_step', '1', true);
  update public.bookings set requester_paid_at = null where id = v_b.id;
  perform set_config('app.booking_payment_step', '', true);

  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_b.requester_id, v_b.provider_id, 'Undid ''I''ve paid''');

  delete from public.notifications
   where user_id = v_b.provider_id and type = 'booking_payment_sent' and not read
     and metadata->>'booking_id' = v_b.id::text;
end;
$$;
revoke all on function public.unmark_booking_paid(uuid) from public, anon;
grant execute on function public.unmark_booking_paid(uuid) to authenticated;

-- 4. Confirm: "Booking confirmed: <title>. Scheduled for Mon 7 Dec, morning (estimate)."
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
  v_when text;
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
    raise exception 'Choose a date from today on.';
  end if;

  perform set_config('app.booking_payment_step', '1', true);
  update public.bookings
     set status = 'confirmed', delivery_date = p_date, delivery_window = p_window
   where id = v_b.id;
  perform set_config('app.booking_payment_step', '', true);

  v_label := case p_window when 'morning' then 'morning' when 'lunch' then 'around lunch' else 'afternoon' end;
  v_title := public.booking_display_title(v_b.id);
  v_when := format('Scheduled for %s, %s (estimate).', to_char(p_date, 'Dy FMDD Mon'), v_label);
  insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
  values (v_b.id, v_b.provider_id, v_b.requester_id, format('Booking confirmed: %s. %s', v_title, v_when));

  update public.notifications n
     set body = format('%s confirmed "%s". %s', coalesce(public.profile_display_name(v_b.provider_id), 'The provider'), v_title, v_when)
   where n.id = (
     select id from public.notifications
      where user_id = v_b.requester_id and type = 'booking_confirmed'
        and metadata->>'booking_id' = v_b.id::text
      order by created_at desc limit 1);
end;
$$;

-- ── 3. Blind reviews ──────────────────────────────────────────────────────
alter table public.bookings add column if not exists completed_at timestamptz;
alter table public.jobs add column if not exists completed_at timestamptz;

-- Existing completed work: when the completion notification was sent, else
-- when the work was created (old enough that its reviews stay visible).
update public.bookings b
   set completed_at = coalesce(
     (select min(n.created_at) from public.notifications n
       where n.type = 'booking_completed' and n.metadata->>'booking_id' = b.id::text),
     b.created_at)
 where b.status = 'completed' and b.completed_at is null;
update public.jobs j
   set completed_at = coalesce(
     (select min(n.created_at) from public.notifications n
       where n.type = 'job_completed' and n.metadata->>'job_id' = j.id::text),
     j.created_at)
 where j.status = 'completed' and j.completed_at is null;

-- Set by the database when the work becomes completed; nobody else writes it.
create or replace function public.stamp_completed_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.status = 'completed' and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    new.completed_at := now();
  elsif tg_op = 'UPDATE' then
    new.completed_at := old.completed_at;
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_completed_at() from public, anon, authenticated;

drop trigger if exists bookings_stamp_completed_at on public.bookings;
create trigger bookings_stamp_completed_at before insert or update on public.bookings
  for each row execute function public.stamp_completed_at();
drop trigger if exists jobs_stamp_completed_at on public.jobs;
create trigger jobs_stamp_completed_at before insert or update on public.jobs
  for each row execute function public.stamp_completed_at();

-- A review shows once the other party has reviewed the same job or booking,
-- or 14 days after the work was completed.
create or replace function public.review_is_visible(p_job uuid, p_booking uuid, p_reviewer_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
           select 1 from public.reviews other
            where other.reviewer_role <> p_reviewer_role
              and ((p_job is not null and other.job_id = p_job)
                or (p_booking is not null and other.booking_id = p_booking)))
      or coalesce(
           (case when p_booking is not null
                 then (select completed_at from public.bookings where id = p_booking)
                 else (select completed_at from public.jobs where id = p_job) end)
             <= now() - interval '14 days',
           false)
$$;
revoke all on function public.review_is_visible(uuid, uuid, text) from public;
grant execute on function public.review_is_visible(uuid, uuid, text) to anon, authenticated;

drop policy if exists "Reviews are publicly readable" on public.reviews;
drop policy if exists "Reviews are readable once both have reviewed" on public.reviews;
create policy "Reviews are readable once both have reviewed" on public.reviews
  for select to authenticated, anon
  using (reviewer_id = (select auth.uid()) or public.review_is_visible(job_id, booking_id, reviewer_role));

-- The "left you a review" notification no longer gives the rating away while
-- the review is still hidden.
create or replace function public.notify_review_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_reviewer text := coalesce(public.profile_display_name(new.reviewer_id), 'Someone');
begin
  if new.job_id is not null then
    select title into v_title from jobs where id = new.job_id;
  elsif new.booking_id is not null then
    v_title := public.booking_display_title(new.booking_id);
  end if;
  v_title := coalesce(v_title, 'your recent work');

  insert into notifications (user_id, type, body, metadata)
  values (
    new.reviewee_id,
    'review_received',
    case when public.review_is_visible(new.job_id, new.booking_id, new.reviewer_role)
      then format('%s left you a %s★ review for "%s".', v_reviewer, new.rating, v_title)
      else format('%s left you a review for "%s". It will appear once you''ve posted yours.', v_reviewer, v_title)
    end,
    jsonb_build_object('job_id', new.job_id, 'booking_id', new.booking_id)
  );
  return new;
exception when others then
  return new;
end;
$$;

-- ── 5. Payment received (jobs) notifies the requester ─────────────────────
-- Same as 20261128090000_payment_received_provider_only.sql, plus an in-app
-- notice to the requester (withdrawn again if still unread on undo).
create or replace function public.mark_job_payment_sorted(p_bid uuid, p_undo boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_actor uuid := auth.uid();
  v_job_id uuid;
  v_bid public.bids%rowtype;
  v_job public.jobs%rowtype;
begin
  perform public.refuse_assistant_token();
  select job_id into v_job_id from public.bids where id = p_bid;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_job from public.jobs where id = v_job_id for share;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_bid from public.bids where id = p_bid and job_id = v_job_id for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_actor is null
     or v_bid.status is distinct from 'accepted'
     or v_actor is distinct from v_bid.provider_id then
    raise exception 'Only the provider who did the job can record payment.';
  end if;
  if v_job.status is distinct from 'completed' then
    raise exception 'Payment can be recorded once the job is complete.';
  end if;
  if v_bid.provider_id = v_job.requester_id
     or exists (
       select 1 from public.bids other
       where other.job_id = v_job.id and other.status = 'accepted' and other.id <> v_bid.id
     ) then
    raise exception 'This job does not have a valid winning offer.';
  end if;

  if coalesce(p_undo, false) = (v_bid.payment_sorted_at is null) then
    return;
  end if;

  if p_undo then
    update public.bids set payment_sorted_at = null, payment_sorted_by = null where id = v_bid.id;
    delete from public.notifications
     where user_id = v_job.requester_id and type = 'payment_received' and not read
       and metadata->>'bid_id' = v_bid.id::text;
  else
    update public.bids set payment_sorted_at = now(), payment_sorted_by = v_actor where id = v_bid.id;
    insert into public.notifications (user_id, type, body, metadata)
    values (v_job.requester_id, 'payment_received',
      format('%s marked payment received for "%s".', coalesce(public.profile_display_name(v_actor), 'The provider'), coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  end if;
end;
$function$;

-- ── 7. Property network prompt: 30 days quiet per member ─────────────────
create table if not exists public.property_network_prompt_state (
  owner_id uuid primary key references public.profiles(id) on delete cascade,
  prompted_at timestamptz not null default now(),
  work_key text check (work_key is null or char_length(work_key) <= 80)
);
alter table public.property_network_prompt_state enable row level security;
revoke all on public.property_network_prompt_state from public, anon, authenticated;
grant select, insert, update on public.property_network_prompt_state to authenticated;
drop policy if exists property_network_prompt_own_read on public.property_network_prompt_state;
create policy property_network_prompt_own_read on public.property_network_prompt_state for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists property_network_prompt_own_add on public.property_network_prompt_state;
create policy property_network_prompt_own_add on public.property_network_prompt_state for insert to authenticated
  with check (owner_id = (select auth.uid()));
drop policy if exists property_network_prompt_own_update on public.property_network_prompt_state;
create policy property_network_prompt_own_update on public.property_network_prompt_state for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "Assistants cannot insert" on public.property_network_prompt_state as restrictive for insert to public with check (not public.is_assistant_token());
create policy "Assistants cannot update" on public.property_network_prompt_state as restrictive for update to public using (not public.is_assistant_token()) with check (not public.is_assistant_token());


