-- A withdrawn offer notifies the requester (bid_withdrawn).
--
-- change_pending_job_offer deleted the offer silently, so the requester's job
-- page and Activity kept showing it until the next navigation (since the web
-- no longer refreshes every 15s, PR #47). Both functions are copied from their
-- live definitions (pg_get_functiondef, 9 Dec 2026); the only changes are:
--   change_pending_job_offer: after the delete, insert a bid_withdrawn notice
--     for the requester ("<provider> withdrew their offer on "<job>"",
--     metadata job_id). A failure there is logged to trigger_errors and never
--     blocks the withdrawal.
--   enqueue_notification_email: 'bid_withdrawn' joins the email allowlist,
--     next to 'new_bid' (offers already email).
-- Push needs nothing here: send-push sends every type that isn't in-app only.

CREATE OR REPLACE FUNCTION public.change_pending_job_offer(p_offer_id uuid, p_intent text, p_amount numeric DEFAULT NULL::numeric, p_message text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare offer public.bids%rowtype; job public.jobs%rowtype;
begin
  perform public.refuse_assistant_token();
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 select * into offer from public.bids where id=p_offer_id;
 if not found or offer.provider_id is distinct from auth.uid() then raise exception 'This offer is unavailable.'; end if;
 select * into job from public.jobs where id=offer.job_id for update;
 if not found or job.status <> 'open' then raise exception 'This job is no longer open.'; end if;
 select * into offer from public.bids where id=p_offer_id for update;
 if not found or offer.status <> 'pending' or offer.provider_id is distinct from auth.uid() then raise exception 'This offer has changed.'; end if;
 if p_intent='withdraw' then
  delete from public.bids where id=offer.id;
  -- Tell the requester (their page and Activity update live through it).
  if job.requester_id is distinct from offer.provider_id then
   begin
    insert into public.notifications (user_id, type, body, metadata)
    values (job.requester_id, 'bid_withdrawn',
     format('%s withdrew their offer on "%s"', coalesce(public.profile_display_name(offer.provider_id), 'A provider'), coalesce(job.title, 'your job')),
     jsonb_build_object('job_id', job.id));
   exception when others then
    -- Never block the withdrawal; keep a record so a failure is visible.
    perform public.log_trigger_error('change_pending_job_offer', sqlstate, sqlerrm, offer.id);
   end;
  end if;
 else raise exception 'Invalid offer action.';
 end if;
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
    'new_bid', 'bid_withdrawn', 'new_booking', 'new_job_invite', 'new_question',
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
