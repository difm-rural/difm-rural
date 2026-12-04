-- Water test 4: option snapshot, blind reviews, "Scheduled for" wording,
-- payment received notice, undo "I've paid", network prompt state.
-- Disposable, empty local PostgreSQL only (creates fixture tables and roles,
-- then rolls back):
--   psql -X -v ON_ERROR_STOP=1 -f tests/water_test_4.sql
begin;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
create function public.is_assistant_token() returns boolean language sql stable as $$ select false $$;
create function public.refuse_assistant_token() returns void language sql as $$ select $$;
grant execute on function public.is_assistant_token() to anon, authenticated;

create table public.profiles(id uuid primary key, full_name text, display_name text);
create table public.services(id uuid primary key, title text, pricing_type text default 'per_unit', is_active boolean default true, closed_at timestamptz);
create table public.bookings(id uuid primary key default gen_random_uuid(), service_id uuid, requester_id uuid, provider_id uuid,
  status text default 'pending', payment_timing text, pricing_snapshot jsonb, created_at timestamptz default now(),
  payment_method text, payment_details_sent_at timestamptz, payment_message_id uuid, requester_paid_at timestamptz,
  delivery_date date, delivery_window text);
create table public.jobs(id uuid primary key, requester_id uuid, status text, title text, created_at timestamptz default now());
create table public.bids(id uuid primary key, job_id uuid, provider_id uuid, status text, payment_sorted_at timestamptz, payment_sorted_by uuid);
create table public.reviews(id uuid primary key default gen_random_uuid(), job_id uuid, booking_id uuid, reviewer_id uuid, reviewee_id uuid,
  reviewer_role text, reviewee_role text, rating integer, comment text, created_at timestamptz default now());
create table public.notifications(id uuid primary key default gen_random_uuid(), user_id uuid, type text, title text, body text,
  metadata jsonb, read boolean default false, created_at timestamptz default now());
create table public.service_booking_messages(id uuid primary key default gen_random_uuid(), booking_id uuid, sender_id uuid, receiver_id uuid,
  content text, created_at timestamptz default clock_timestamp());
alter table public.reviews enable row level security;
create policy "Reviews are publicly readable" on public.reviews for select to authenticated, anon using (true);
create policy "own insert" on public.reviews for insert to authenticated with check (reviewer_id = auth.uid());
grant select, insert on public.reviews to anon, authenticated;
grant select, update on public.bookings, public.jobs to authenticated; -- fixture: the checks update and read them
grant select on public.notifications, public.service_booking_messages to authenticated;

-- An old completed booking (its completion notification 20 days ago) and its
-- one review: the backfill keeps that review visible.
insert into public.profiles values
 ('00000000-0000-0000-0000-00000000000a','Paula Provider',null),('00000000-0000-0000-0000-00000000000b','Rita Moana',null),
 ('00000000-0000-0000-0000-00000000000c','Sam Smith',null);
insert into public.services(id, title) values ('20000000-0000-0000-0000-000000000001','Water delivery');
insert into public.bookings(id, service_id, requester_id, provider_id, status, pricing_snapshot, created_at) values
 ('30000000-0000-0000-0000-000000000009','20000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a',
  'completed','{"version":1,"option_label":"5,000 L","rate":180}', now() - interval '30 days');
insert into public.notifications(user_id, type, metadata, created_at) values
 ('00000000-0000-0000-0000-00000000000b','booking_completed','{"booking_id":"30000000-0000-0000-0000-000000000009"}', now() - interval '20 days');
insert into public.reviews(booking_id, reviewer_id, reviewee_id, reviewer_role, reviewee_role, rating) values
 ('30000000-0000-0000-0000-000000000009','00000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000a','requester','provider',5);

\ir ../supabase/migrations/20261206090000_water_test_4.sql

create trigger bookings_notify_created after insert on public.bookings for each row execute function public.notify_booking_created();
create trigger bookings_notify_status_change after update on public.bookings for each row execute function public.notify_booking_status_change();
create trigger reviews_notify_created after insert on public.reviews for each row execute function public.notify_review_created();
create trigger notify_booking_msg after insert on public.service_booking_messages for each row execute function public.notify_new_booking_message();

create function pg_temp.as_user(p uuid) returns void language plpgsql as $$
begin perform set_config('test.uid', coalesce(p::text, ''), true); end $$;
create function pg_temp.expect_error(p_sql text, p_message text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then
    if sqlerrm not like '%' || p_message || '%' then raise exception 'Expected "%", got "%"', p_message, sqlerrm; end if;
    return;
  end;
  raise exception 'Expected error "%" but it succeeded: %', p_message, p_sql;
end $$;
create function pg_temp.check(ok boolean, what text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'Failed: %', what; end if; end $$;

do $$
declare
  paula constant uuid := '00000000-0000-0000-0000-00000000000a';
  rita constant uuid := '00000000-0000-0000-0000-00000000000b';
  svc constant uuid := '20000000-0000-0000-0000-000000000001';
  bk constant uuid := '30000000-0000-0000-0000-000000000001';
  plain constant uuid := '30000000-0000-0000-0000-000000000002';
  body text; n integer;
begin
  -- Backfill: snapshot option copied, old completion stamped from its notification.
  perform pg_temp.check((select option_label = '5,000 L' and option_price = 180 and completed_at < now() - interval '19 days'
    from public.bookings where id = '30000000-0000-0000-0000-000000000009'), 'backfill');

  -- 1. Option snapshot: from the client, else from the pricing snapshot; fixed afterwards.
  insert into public.bookings(id, service_id, requester_id, provider_id, payment_timing, option_label, option_price)
  values (bk, svc, rita, paula, 'upfront', '  10,000 L ', 320);
  insert into public.bookings(id, service_id, requester_id, provider_id, pricing_snapshot)
  values (plain, svc, rita, paula, '{"version":1,"option_label":null,"rate":90}');
  perform pg_temp.check((select option_label = '10,000 L' and option_price = 320 from public.bookings where id = bk), 'client option');
  perform pg_temp.check((select option_label is null and option_price = 90 from public.bookings where id = plain), 'snapshot price');
  perform pg_temp.check(public.booking_display_title(bk) = 'Water delivery — 10,000 L', 'display title');
  perform pg_temp.check(public.booking_display_title(plain) = 'Water delivery', 'title without option');
  select n2.body into body from public.notifications n2 where n2.type = 'new_booking' and n2.metadata->>'booking_id' = bk::text;
  perform pg_temp.check(body = 'Rita Moana sent a booking request for "Water delivery — 10,000 L". Confirm or decline.', 'new booking: ' || coalesce(body, 'none'));
  perform pg_temp.expect_error(format('update public.bookings set option_label = %L where id = %L', 'Other', bk), 'cannot be changed');
end $$;

set role authenticated;
do $$
declare
  paula constant uuid := '00000000-0000-0000-0000-00000000000a';
  rita constant uuid := '00000000-0000-0000-0000-00000000000b';
  sam constant uuid := '00000000-0000-0000-0000-00000000000c';
  bk constant uuid := '30000000-0000-0000-0000-000000000001';
  body text; n integer; d date := (now() at time zone 'Pacific/Auckland')::date + 3; line text;
begin
  -- Paid in advance: details, paid, undo, paid again, confirm.
  perform pg_temp.as_user(paula);
  perform public.send_booking_payment_details(bk, 'cash', 'Cash please');
  select n2.body into body from public.notifications n2 where n2.type = 'booking_payment_requested';
  perform pg_temp.check(body like 'Paula Provider accepted your request for "Water delivery — 10,000 L"%', 'payment requested: ' || coalesce(body, 'none'));

  perform pg_temp.as_user(rita);
  perform public.mark_booking_paid(bk);
  perform pg_temp.check((select count(*) = 1 from public.notifications where type = 'booking_payment_sent'), 'paid notice');
  perform pg_temp.as_user(sam);
  perform pg_temp.expect_error(format('select public.unmark_booking_paid(%L)', bk), 'Only the requester');
  perform pg_temp.as_user(rita);
  perform public.unmark_booking_paid(bk);
  perform pg_temp.check((select requester_paid_at is null from public.bookings where id = bk), 'undo clears paid');
  perform pg_temp.check((select count(*) = 0 from public.notifications where type = 'booking_payment_sent'), 'unread paid notice withdrawn');
  perform pg_temp.check((select content = 'Undid ''I''ve paid''' from public.service_booking_messages where booking_id = bk order by created_at desc limit 1), 'undo chat line');
  select n2.body into body from public.notifications n2 where n2.type = 'new_message' and n2.user_id = paula;
  perform pg_temp.check(body = 'New message from Rita Moana about "Water delivery — 10,000 L"', 'undo tells the provider: ' || coalesce(body, 'none'));
  perform public.unmark_booking_paid(bk); -- nothing to undo: no second line
  perform pg_temp.check((select count(*) = 1 from public.service_booking_messages where content like 'Undid%'), 'undo once');
  perform public.mark_booking_paid(bk);
  perform pg_temp.check((select requester_paid_at is not null from public.bookings where id = bk), 'paid again');

  perform pg_temp.as_user(paula);
  perform pg_temp.expect_error(format('select public.confirm_upfront_booking(%L,%L,%L)', bk, d - 10, 'morning'), 'from today on');
  perform public.confirm_upfront_booking(bk, d, 'lunch');
  select content into line from public.service_booking_messages where booking_id = bk and content like 'Booking confirmed:%';
  perform pg_temp.check(line = format('Booking confirmed: Water delivery — 10,000 L. Scheduled for %s, around lunch (estimate).', to_char(d, 'Dy FMDD Mon')), 'confirm line: ' || line);
  perform pg_temp.check(public.is_booking_payment_event(line), 'confirm line is a status line');
  perform pg_temp.check(public.is_booking_payment_event('Booking confirmed: delivery Tue 1 Dec, morning (estimate).'), 'old confirm line still a status line');
  select n2.body into body from public.notifications n2 where n2.type = 'booking_confirmed';
  perform pg_temp.check(body = format('Paula Provider confirmed "Water delivery — 10,000 L". Scheduled for %s, around lunch (estimate).', to_char(d, 'Dy FMDD Mon')), 'confirm notice: ' || coalesce(body, 'none'));
  perform pg_temp.check((select count(*) = 0 from public.notifications where type = 'new_message' and metadata->>'booking_id' = bk::text and user_id = rita), 'status lines send no new_message');

  perform pg_temp.as_user(rita);
  perform pg_temp.expect_error(format('select public.unmark_booking_paid(%L)', bk), 'already been confirmed');

  -- 3. Blind reviews: complete, Paula reviews first; hidden from Rita and the public.
  perform pg_temp.as_user(paula);
  update public.bookings set status = 'completed' where id = bk;
  perform pg_temp.check((select completed_at > now() - interval '1 minute' from public.bookings where id = bk), 'completed_at stamped');
  update public.bookings set completed_at = now() - interval '30 days' where id = bk;
  perform pg_temp.check((select completed_at > now() - interval '1 minute' from public.bookings where id = bk), 'completed_at cannot be edited');
  insert into public.reviews(booking_id, reviewer_id, reviewee_id, reviewer_role, reviewee_role, rating)
  values (bk, paula, rita, 'provider', 'requester', 4);
  perform pg_temp.check((select count(*) = 1 from public.reviews where booking_id = bk), 'author sees own review');
  select n2.body into body from public.notifications n2 where n2.type = 'review_received' and n2.user_id = rita;
  perform pg_temp.check(body = 'Paula Provider left you a review for "Water delivery — 10,000 L". It will appear once you''ve posted yours.', 'blind notice: ' || coalesce(body, 'none'));
  perform pg_temp.as_user(rita);
  perform pg_temp.check((select count(*) = 0 from public.reviews where booking_id = bk), 'hidden from the other party');
  perform pg_temp.as_user(sam);
  perform pg_temp.check((select count(*) = 0 from public.reviews where booking_id = bk), 'hidden from others');
  perform pg_temp.check((select count(*) = 1 from public.reviews where booking_id = '30000000-0000-0000-0000-000000000009'), 'old single review visible after 14 days');

  -- Rita reviews: both now visible to everyone; her notice to Paula has the rating.
  perform pg_temp.as_user(rita);
  insert into public.reviews(booking_id, reviewer_id, reviewee_id, reviewer_role, reviewee_role, rating)
  values (bk, rita, paula, 'requester', 'provider', 5);
  perform pg_temp.check((select count(*) = 2 from public.reviews where booking_id = bk), 'both visible to Rita');
  perform pg_temp.as_user(null);
  perform pg_temp.check((select count(*) = 2 from public.reviews where booking_id = bk), 'both visible to the public');
  select n2.body into body from public.notifications n2 where n2.type = 'review_received' and n2.user_id = paula;
  perform pg_temp.check(body = 'Rita Moana left you a 5★ review for "Water delivery — 10,000 L".', 'second notice: ' || coalesce(body, 'none'));

  -- 7. Prompt state: own row only.
  perform pg_temp.as_user(rita);
  insert into public.property_network_prompt_state(owner_id, work_key) values (rita, 'booking:' || bk);
  update public.property_network_prompt_state set work_key = null, prompted_at = now() where owner_id = rita;
  perform pg_temp.expect_error(format('insert into public.property_network_prompt_state(owner_id) values (%L)', paula), 'row-level security');
  perform pg_temp.as_user(paula);
  perform pg_temp.check((select count(*) = 0 from public.property_network_prompt_state), 'others'' prompt state hidden');
end $$;
reset role;

-- 14 days after completion a single review shows even without the other one.
do $$
declare
  bk constant uuid := '30000000-0000-0000-0000-000000000002';
begin
  update public.bookings set status = 'completed' where id = bk;
  insert into public.reviews(booking_id, reviewer_id, reviewee_id, reviewer_role, reviewee_role, rating)
  values (bk, '00000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-00000000000b', 'provider', 'requester', 3);
  perform pg_temp.check(not public.review_is_visible(null, bk, 'provider'), 'hidden at first');
  alter table public.bookings disable trigger bookings_stamp_completed_at;
  update public.bookings set completed_at = now() - interval '15 days' where id = bk;
  alter table public.bookings enable trigger bookings_stamp_completed_at;
  perform pg_temp.check(public.review_is_visible(null, bk, 'provider'), 'visible after 14 days');
end $$;

-- 5. Payment received on a job: requester notified (in-app); undo withdraws it.
do $$
declare
  paula constant uuid := '00000000-0000-0000-0000-00000000000a';
  rita constant uuid := '00000000-0000-0000-0000-00000000000b';
  job constant uuid := '40000000-0000-0000-0000-000000000001';
  bid constant uuid := '50000000-0000-0000-0000-000000000001';
  body text;
begin
  insert into public.jobs(id, requester_id, status, title) values (job, rita, 'completed', 'Boundary fence');
  insert into public.bids values (bid, job, paula, 'accepted', null, null);
  perform pg_temp.check((select completed_at is not null from public.jobs where id = job), 'job completed_at on insert');
  perform pg_temp.as_user(paula);
  perform public.mark_job_payment_sorted(bid);
  select n2.body into body from public.notifications n2 where n2.type = 'payment_received' and n2.user_id = rita;
  perform pg_temp.check(body = 'Paula Provider marked payment received for "Boundary fence".', 'payment received: ' || coalesce(body, 'none'));
  perform public.mark_job_payment_sorted(bid, true);
  perform pg_temp.check((select count(*) = 0 from public.notifications where type = 'payment_received'), 'undo withdraws the unread notice');
end $$;

\echo 'water_test_4.sql: all checks passed'
rollback;
