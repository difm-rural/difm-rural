begin;
-- The bank account is never part of a public profile or work proposal.
create table public.member_bank_details (
  member_id uuid primary key default auth.uid() references auth.users on delete cascade,
  account_name text not null check (length(btrim(account_name)) between 1 and 120 and account_name !~ '[[:cntrl:]]'),
  account_number text not null check (account_number ~ '^[0-9]{2}-[0-9]{4}-[0-9]{7}-[0-9]{2,3}$')
);
alter table public.member_bank_details enable row level security;
revoke all on public.member_bank_details from public,anon,authenticated;
grant select,insert,update,delete on public.member_bank_details to authenticated;
create policy owner_only on public.member_bank_details for all to authenticated
 using (member_id=auth.uid()) with check (member_id=auth.uid());
create policy no_assistants on public.member_bank_details as restrictive for all
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());

create or replace function public.previous_job_bank_details()
returns table(account_name text,account_number text)
language plpgsql stable security invoker set search_path='' as $$
begin
 perform public.refuse_assistant_token();
 return query select b.account_name,b.account_number from public.member_bank_details b where member_id=auth.uid();
end $$;

-- Scope each job negotiation to the winning bid, including after reassignment.
create table public.work_price_changes (
 id uuid primary key default gen_random_uuid(),
 bid_id uuid references public.bids on delete cascade,
 booking_id uuid references public.bookings on delete cascade,
 proposed_by uuid not null, amount numeric not null, note text, materials boolean,
 status text not null default 'pending' check(status in ('pending','accepted','declined','withdrawn')),
 proposed_at timestamptz not null default clock_timestamp(), resolved_at timestamptz,
 check(num_nonnulls(bid_id,booking_id)=1)
);
create unique index one_open_bid_price on public.work_price_changes(bid_id) where status='pending';
create unique index one_open_booking_price on public.work_price_changes(booking_id) where status='pending';
create table public.work_receipts (
 id uuid primary key default gen_random_uuid(),
 bid_id uuid references public.bids on delete cascade,
 booking_id uuid references public.bookings on delete cascade,
 recorded_by uuid not null, amount numeric not null, received_on date not null,
 recorded_at timestamptz not null default now(), undone_at timestamptz,
 check(num_nonnulls(bid_id,booking_id)=1)
);
create unique index one_bid_receipt on public.work_receipts(bid_id) where undone_at is null;
create unique index one_booking_receipt on public.work_receipts(booking_id) where undone_at is null;
alter table public.work_price_changes enable row level security;
alter table public.work_receipts enable row level security;
revoke all on public.work_price_changes,public.work_receipts from public,anon,authenticated;
create policy no_assistants on public.work_price_changes as restrictive for all
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create policy no_assistants on public.work_receipts as restrictive for all
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());

-- Keep existing history, notifications, undo rules and paid status transitions
-- behind the participant checks and the same row lock as the new records.
alter function public.set_booking_agreed_price(uuid,numeric,text,boolean) rename to apply_accepted_booking_price;
revoke execute on function public.apply_accepted_booking_price(uuid,numeric,text,boolean),
 public.mark_job_payment_sorted(uuid,boolean),public.mark_booking_payment_received(uuid,boolean)
 from public,anon,authenticated;

create function public.work_price_action(
 p_bid uuid default null,p_booking uuid default null,p_action text default 'read',
 p_amount numeric default null,p_note text default null,p_materials boolean default null,
 p_change uuid default null,p_day date default null,p_expected numeric default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid := auth.uid();
 customer uuid; provider uuid; other_party uuid; job uuid; stage text;
 paid boolean; current_amount numeric; pending record; accepted record; receipt record;
 line text; today date;
begin
 perform public.refuse_assistant_token();
 if actor is null or num_nonnulls(p_booking,p_bid)<>1 then raise exception 'Choose one arrangement.'; end if;
 if p_booking is not null then
   select requester_id,provider_id,status,payment_received_at is not null,
    coalesce(agreed_price,case when quote_accepted_at is not null then quote_amount end)
   into customer,provider,stage,paid,current_amount from public.bookings
   where id=p_booking and auth.uid() in (requester_id,provider_id) for update;
   if stage is null or stage not in ('confirmed','in_progress','completed') then raise exception 'Booking unavailable.'; end if;
 else
   select j.id,j.requester_id,b.provider_id,j.status,b.payment_sorted_at is not null,
    coalesce(c.final_total,case when b.pricing_type='fixed' then b.amount end)
   into job,customer,provider,stage,paid,current_amount
   from public.bids b join public.jobs j on j.id=b.job_id
   left join public.job_completions c on c.job_id=j.id and c.provider_id=b.provider_id
   where b.id=p_bid and b.status='accepted' and auth.uid() in (j.requester_id,b.provider_id)
   for update of j,b;
   if stage is null or stage not in ('accepted','in_progress','awaiting_completion','completed') then raise exception 'Job unavailable.'; end if;
 end if;
 if customer is null or provider is null or customer=provider then raise exception 'Invalid participants.'; end if;
 other_party:=case when actor=customer then provider else customer end;
 select * into pending from public.work_price_changes where (bid_id=p_bid or booking_id=p_booking) and status='pending';
 select * into accepted from public.work_price_changes where (bid_id=p_bid or booking_id=p_booking) and status='accepted'
   order by resolved_at desc limit 1;
 if p_bid is not null then current_amount:=coalesce(accepted.amount,current_amount); end if;
 select * into receipt from public.work_receipts where (bid_id=p_bid or booking_id=p_booking) and undone_at is null;
 today:=(now() at time zone 'Pacific/Auckland')::date;
 if p_action='read' then
   return jsonb_build_object('total',current_amount,'paid',paid,'note',accepted.note,'materials',accepted.materials,
     'pending',case when pending.id is not null then jsonb_build_object('id',pending.id,'mine',pending.proposed_by=actor,
        'amount',pending.amount,'note',pending.note,'materials',pending.materials) end,
     'receipt',case when paid and receipt.id is not null then jsonb_build_object('amount',receipt.amount,'day',receipt.received_on) end);
 end if;
 if paid and p_action<>'undo' then raise exception 'Payment already recorded.'; end if;
 if p_action in ('receive','undo') then
   if actor<>provider or stage<>'completed' or pending.id is not null then raise exception 'Check the confirmed total before recording payment.'; end if;
   if p_action='receive' then
     if p_amount is null or p_amount<=0 or p_amount>99999999.99 or p_amount<>round(p_amount,2)
       or (current_amount is not null and current_amount<>p_amount)
       or p_day is null or not isfinite(p_day) or p_day>today then raise exception 'Check the received amount and date.'; end if;
     insert into public.work_receipts(bid_id,booking_id,recorded_by,amount,received_on) values(p_bid,p_booking,actor,p_amount,p_day);
   else
     if not paid then raise exception 'No payment to undo.'; end if;
     update public.work_receipts set undone_at=clock_timestamp() where id=receipt.id;
   end if;
   if p_bid is not null then perform public.mark_job_payment_sorted(p_bid,p_action='undo');
   else perform public.mark_booking_payment_received(p_booking,p_action='undo'); end if;
   return '{}'::jsonb;
 end if;
 if p_action='propose' then
   if pending.id is not null or p_expected is distinct from current_amount then raise exception 'Price changed. Refresh first.'; end if;
   if p_amount is null or p_amount<0 or p_amount<>round(p_amount,2) or p_amount>99999999.99
    or (p_booking is not null and (p_amount<=0 or p_amount>=1000000)) or length(p_note)>300 then raise exception 'Check the proposed amount and note.'; end if;
   insert into public.work_price_changes(bid_id,booking_id,proposed_by,amount,note,materials)
    values(p_bid,p_booking,actor,p_amount,nullif(btrim(p_note),''),p_materials);
   line:='Proposed total: '||public.nz_money_text(p_amount)||' NZD. Review the price on this '||case when job is null then 'booking.' else 'job.' end;
 elsif p_action in ('accept','decline','withdraw') then
   if pending.id is null or pending.id is distinct from p_change or (actor=pending.proposed_by)<>(p_action='withdraw') then
     raise exception 'This proposal cannot be changed.'; end if;
   update public.work_price_changes set resolved_at=clock_timestamp(),
    status=case p_action when 'accept' then 'accepted' when 'decline' then 'declined' else 'withdrawn' end where id=pending.id;
   if p_action='accept' then
     if job is null then
       perform public.apply_accepted_booking_price(p_booking,pending.amount,pending.note,pending.materials);
       return '{}'::jsonb;
     end if;
     if stage='completed' then
       if exists(select from public.business_work where source_job_id=job and owner_id=provider and invoice_amount is not null
           and documents->'invoice'->>'status' is distinct from 'Draft' and invoice_amount<>pending.amount)
        then raise exception 'An issued invoice has a different total.'; end if;
       insert into public.job_completions(job_id,requester_id,provider_id,final_total) values(job,customer,provider,pending.amount)
        on conflict(job_id) do update set final_total=excluded.final_total;
     end if;
   end if;
   line:=case p_action when 'accept' then 'Agreed total: ' when 'decline' then 'Declined proposed total: ' else 'Withdrew proposed total: ' end
     ||public.nz_money_text(pending.amount)||' NZD.';
 else raise exception 'Unknown price action.'; end if;
 if job is null then
  insert into public.service_booking_messages(booking_id,sender_id,receiver_id,content) values(p_booking,actor,other_party,line);
 else
  insert into public.messages(job_id,sender_id,receiver_id,content) values(job,actor,other_party,line);
 end if;
 return '{}'::jsonb;
end $$;
revoke all on function public.work_price_action(uuid,uuid,text,numeric,text,boolean,uuid,date,numeric) from public,anon;
grant execute on function public.work_price_action(uuid,uuid,text,numeric,text,boolean,uuid,date,numeric) to authenticated;

-- Old callers, including the finish_booking workflow, can only propose.
create function public.set_booking_agreed_price(p_booking uuid,p_amount numeric,p_note text default null,p_materials_included boolean default null)
returns void language plpgsql security definer set search_path='' as $$
declare state jsonb;
begin
 perform public.refuse_assistant_token();
 state:=public.work_price_action(p_booking=>p_booking);
 perform public.work_price_action(p_booking=>p_booking,p_action=>'propose',p_amount=>p_amount,p_note=>p_note,
   p_materials=>p_materials_included,p_expected=>(state->>'total')::numeric);
end $$;
revoke all on function public.set_booking_agreed_price(uuid,numeric,text,boolean) from public,anon;
grant execute on function public.set_booking_agreed_price(uuid,numeric,text,boolean) to authenticated;

create or replace function public.finish_job(p_job uuid,p_note text,p_total numeric,p_agreed boolean)
returns void language plpgsql security definer set search_path='' as $$
declare bid uuid; state jsonb; agreed numeric; owner_id uuid;
begin
 perform public.refuse_assistant_token();
 select requester_id into owner_id from public.jobs where id=p_job and status='accepted' for update;
 select id into bid from public.bids where job_id=p_job and status='accepted' and provider_id=auth.uid();
 if owner_id is null or bid is null or not exists(select from public.work_schedules where job_id=p_job and arrival_start_at is not null)
 then raise exception 'Only the booked provider can complete a confirmed job.'; end if;
 state:=public.work_price_action(p_bid=>bid);
 agreed:=(state->>'total')::numeric;
 if p_total is not null and p_agreed is not true then raise exception 'Confirm the final total.'; end if;
 if p_total is not null and p_total is distinct from agreed then
   perform public.work_price_action(p_bid=>bid,p_action=>'propose',p_amount=>p_total,p_expected=>agreed);
 end if;
 insert into public.job_completions(job_id,requester_id,provider_id,note,final_total)
 values(p_job,owner_id,auth.uid(),nullif(btrim(p_note),''),agreed);
 update public.jobs set status='completed' where id=p_job;
end $$;

-- Recognise amount-bearing receipt lines as events to avoid duplicate notifications.
create or replace function public.is_job_event_line(p_content text)
returns boolean language plpgsql stable set search_path='' as $$
begin
  perform public.refuse_assistant_token();
  return coalesce(p_content,'') like 'Payment marked received ✓ · $% NZD'
      or coalesce(p_content, '') like 'Confirmed: I''ll be there around %'
      or coalesce(p_content, '') in ('Payment all taken care of ✓', 'Payment marked as not sorted yet', 'Job marked complete ✓',
                                     'Payment marked received ✓', 'Payment received undone')
      or coalesce(p_content, '') like 'Cancelled this job.%';
end $$;
create or replace function public.is_booking_payment_event(p_content text)
returns boolean language plpgsql stable set search_path='' as $$
begin
  perform public.refuse_assistant_token();
  return coalesce(p_content,'') like 'Payment marked received ✓ · $% NZD'
      or coalesce(p_content, '') like 'Payment details for this booking:%'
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
      or coalesce(p_content, '') like 'Agreed price changed: $%';
end $$;

-- Keep the receipt amount in the original chat event, including after an undo.
create or replace function public.mark_job_payment_sorted(p_bid uuid, p_undo boolean default false)
 returns void
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_actor uuid := auth.uid();
  v_job_id uuid;
  v_bid public.bids;
  v_job public.jobs;
  v_name text;
  v_other uuid;
begin
  perform public.refuse_assistant_token();
  select job_id into v_job_id from public.bids where id = p_bid;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_job from public.jobs where id = v_job_id for share;
  if not found then raise exception 'This offer is unavailable.'; end if;

  select * into v_bid from public.bids where id = p_bid and job_id = v_job_id for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_bid.status is distinct from 'accepted'
     or not public.can_mark_payment_received(v_actor, v_job.requester_id, v_bid.provider_id) then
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

  v_other := case when v_actor = v_job.requester_id then v_bid.provider_id else v_job.requester_id end;
  v_name := coalesce(public.profile_display_name(v_actor), case when v_actor = v_job.requester_id then 'The requester' else 'The provider' end);

  if p_undo then
    update public.bids set payment_sorted_at = null, payment_sorted_by = null where id = v_bid.id;
    delete from public.notifications
     where type = 'payment_received' and not read
       and metadata->>'bid_id' = v_bid.id::text;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received_undone');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_other, 'Payment received undone');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received_undone',
      format('%s undid "payment received" for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  else
    update public.bids set payment_sorted_at = now(), payment_sorted_by = v_actor where id = v_bid.id;
    insert into public.job_history (job_id, actor_id, event) values (v_job.id, v_actor, 'payment_received');
    insert into public.messages (job_id, sender_id, receiver_id, content)
    values (v_job.id, v_actor, v_other, 'Payment marked received ✓ · ' ||
      (select public.nz_money_text(amount) from public.work_receipts where bid_id=p_bid and undone_at is null) || ' NZD');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received',
      format('%s marked payment received for "%s".', v_name, coalesce(v_job.title, 'your job')),
      jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id, 'sender_id', v_actor));
  end if;
end;
$function$;
create or replace function public.mark_booking_payment_received(p_booking uuid, p_undo boolean default false)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := auth.uid();
  v_b public.bookings;
  v_name text;
  v_title text;
  v_other uuid;
begin
  perform public.refuse_assistant_token();
  select * into v_b from public.bookings where id = p_booking for update;
  if not found then raise exception 'This booking is unavailable.'; end if;
  if not public.can_mark_payment_received(v_actor, v_b.requester_id, v_b.provider_id) then
    raise exception 'Only the provider who did the work can record payment.';
  end if;
  if v_b.status is distinct from 'completed' then
    raise exception 'Payment can be recorded once the booking is complete.';
  end if;

  if coalesce(p_undo, false) = (v_b.payment_received_at is null) then
    return;
  end if;

  v_other := case when v_actor = v_b.requester_id then v_b.provider_id else v_b.requester_id end;
  v_name := coalesce(public.profile_display_name(v_actor), case when v_actor = v_b.requester_id then 'The requester' else 'The provider' end);
  v_title := coalesce(public.booking_display_title(v_b.id), 'your booking');
  perform set_config('app.booking_payment_received', '1', true);

  if p_undo then
    update public.bookings set payment_received_at = null, payment_received_by = null where id = v_b.id;
    delete from public.notifications
     where type = 'payment_received' and not read
       and metadata->>'booking_id' = v_b.id::text;
    insert into public.booking_history (booking_id, actor_id, event) values (v_b.id, v_actor, 'payment_received_undone');
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (v_b.id, v_actor, v_other, 'Payment received undone');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received_undone',
      format('%s undid "payment received" for "%s".', v_name, v_title),
      jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id, 'sender_id', v_actor));
  else
    update public.bookings set payment_received_at = now(), payment_received_by = v_actor where id = v_b.id;
    insert into public.booking_history (booking_id, actor_id, event) values (v_b.id, v_actor, 'payment_received');
    insert into public.service_booking_messages (booking_id, sender_id, receiver_id, content)
    values (v_b.id, v_actor, v_other, 'Payment marked received ✓ · ' ||
      (select public.nz_money_text(amount) from public.work_receipts where booking_id=p_booking and undone_at is null) || ' NZD');
    insert into public.notifications (user_id, type, body, metadata)
    values (v_other, 'payment_received',
      format('%s marked payment received for "%s".', v_name, v_title),
      jsonb_build_object('booking_id', v_b.id, 'service_id', v_b.service_id, 'sender_id', v_actor));
  end if;
  perform set_config('app.booking_payment_received', '', true);
end;
$$;

-- Confirmation and replacement instructions use any mutually approved revision.
CREATE OR REPLACE FUNCTION public.confirm_job(p_bid uuid, p_arrival timestamp with time zone, p_method text, p_message text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_bid public.bids;
  v_job public.jobs;
  v_end timestamptz;
  v_finish timestamptz;
  v_provider_name text;
  v_time text;
  v_label text;
  v_body text;
  v_day_suffix text;
  v_day_line text;
  v_note text;
  v_msg_id uuid;
  v_ws public.work_schedules;
begin
  perform public.refuse_assistant_token();
  v_note := nullif(left(btrim(coalesce(p_note, '')), 500), '');
  select * into v_bid from public.bids where id = p_bid for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_bid.provider_id is distinct from auth.uid() or v_bid.status <> 'accepted' then
    raise exception 'Only the accepted provider can confirm the job.';
  end if;
  if p_method not in ('bank_transfer','cash','invoice','agreed') then
    raise exception 'Unknown payment method.';
  end if;

  select * into v_job from public.jobs where id = v_bid.job_id;
  if not found or v_job.status not in ('accepted','in_progress') then
    raise exception 'This job is not in a state to confirm.';
  end if;
  if p_arrival <= now() then
    raise exception 'Choose an arrival time in the future and a finish time after it';
  end if;

  v_end := p_arrival + interval '30 minutes';
  v_finish := public.arrival_expected_finish(p_arrival, v_end, null);
  v_time := to_char(p_arrival at time zone 'Pacific/Auckland', 'Dy FMDD Mon YYYY, FMHH12:MI am');
  v_label := case p_method
    when 'bank_transfer' then 'bank transfer'
    when 'cash' then 'cash on the day'
    when 'invoice' then 'invoice'
    else 'already agreed' end;
  select full_name into v_provider_name from public.profiles where id = v_bid.provider_id;

  -- One combined thread message: arrival (and how it matches the requested
  -- date), payment (with amount), optional note, then any payment details.
  -- How the chosen day relates to the date the requester asked for.
  select n.suffix, n.line into v_day_suffix, v_day_line
    from public.job_requested_day_note(
      v_job.schedule_type, v_job.scheduled_date, v_job.date_from, v_job.date_to,
      (p_arrival at time zone 'Pacific/Auckland')::date) n;

  v_body := format('Confirmed: I''ll be there around %s%s.', v_time, v_day_suffix);
  if v_day_line <> '' then
    v_body := v_body || E'\n' || v_day_line;
  end if;
  select coalesce(change.amount,v_bid.amount),case when change.amount is null then v_bid.pricing_type else 'fixed' end
    into v_bid.amount,v_bid.pricing_type
    from (select (select amount from public.work_price_changes where bid_id=p_bid and status='accepted'
          order by resolved_at desc limit 1) as amount) change;
  v_body := v_body || E'\n' || public.job_payment_line(v_bid.amount, v_bid.pricing_type, p_method);
  if v_note is not null then
    v_body := v_body || E'\n' || 'Note: ' || v_note;
  end if;
  if coalesce(btrim(p_message), '') <> '' then
    v_body := v_body || E'\n\n' || p_message;
  end if;
  insert into public.messages (job_id, sender_id, receiver_id, content)
  values (v_job.id, v_bid.provider_id, v_job.requester_id, v_body)
  returning id into v_msg_id;

  -- Arrival (reuses the shared finish rule).
  update public.work_schedules
     set arrival_start_at = p_arrival, arrival_end_at = v_end, expected_complete_at = v_finish,
         set_by = v_bid.provider_id, completion_prompted_at = null, updated_at = now()
   where job_id = v_job.id
  returning * into v_ws;
  if v_ws.id is null then
    insert into public.work_schedules (
      job_id, requester_id, provider_id, arrival_start_at, arrival_end_at, expected_complete_at, set_by
    ) values (
      v_job.id, v_job.requester_id, v_bid.provider_id, p_arrival, v_end, v_finish, v_bid.provider_id
    )
    returning * into v_ws;
  end if;

  -- Payment.
  update public.bids
     set payment_method = p_method, payment_details_sent_at = now(), payment_message_id = v_msg_id
   where id = v_bid.id;

  -- One notification (suppresses the individual arrival/payment ones).
  insert into public.notifications (user_id, type, body, metadata)
  values (
    v_job.requester_id, 'job_confirmed',
    format('%s confirmed "%s": around %s, %s.',
      coalesce(v_provider_name, 'The provider'), coalesce(v_job.title, 'the job'), v_time, v_label),
    jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id)
  );
end;
$function$;
CREATE OR REPLACE FUNCTION public.set_job_payment_method(p_bid uuid, p_method text, p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_bid public.bids;
  v_job public.jobs;
  v_body text;
  v_msg_id uuid;
begin
  perform public.refuse_assistant_token();
  select * into v_bid from public.bids where id = p_bid for update;
  if not found then raise exception 'This offer is unavailable.'; end if;
  if v_bid.provider_id is distinct from auth.uid() or v_bid.status <> 'accepted' then
    raise exception 'Only the accepted provider can set the payment method.';
  end if;
  if p_method not in ('bank_transfer','cash','invoice','agreed') then
    raise exception 'Unknown payment method.';
  end if;

  select * into v_job from public.jobs where id = v_bid.job_id;
  if not found or v_job.status not in ('accepted','in_progress') then
    raise exception 'This job is not in a state to arrange payment.';
  end if;

  select coalesce(change.amount,v_bid.amount),case when change.amount is null then v_bid.pricing_type else 'fixed' end
    into v_bid.amount,v_bid.pricing_type
    from (select (select amount from public.work_price_changes where bid_id=p_bid and status='accepted'
          order by resolved_at desc limit 1) as amount) change;
  v_body := public.job_payment_line(v_bid.amount, v_bid.pricing_type, p_method);
  if coalesce(btrim(p_message), '') <> '' then
    v_body := v_body || E'\n\n' || p_message;
  end if;
  insert into public.messages (job_id, sender_id, receiver_id, content)
  values (v_job.id, v_bid.provider_id, v_job.requester_id, v_body)
  returning id into v_msg_id;

  update public.bids
    set payment_method = p_method,
        payment_details_sent_at = now(),
        payment_message_id = v_msg_id
    where id = v_bid.id;

  insert into public.notifications (user_id, type, body, metadata)
  values (
    v_job.requester_id,
    'payment_details_sent',
    format('The provider shared how to pay for "%s".', coalesce(v_job.title, 'your job')),
    jsonb_build_object('job_id', v_job.id, 'bid_id', v_bid.id)
  );
end;
$function$;
commit;
