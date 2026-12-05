-- Offers: a fifth price basis, "Quote provided separately" (pricing_type
-- 'separate_quote'), for a written quote or estimate the provider gave the
-- requester outside the app. The requester still accepts it here.
--
--   bids.quote_sent_via  'email' | 'in_person' | 'message'; required for this
--                        basis, null for every other basis.
--   bids.amount          now nullable, but only for this basis (the quote
--                        total is optional; when given it must be positive).
--   line_items           may be empty for this basis.
--
-- Also:
--   - the website edit RPC (update_pending_job_offer_details) accepts the
--     basis and can switch to or from it,
--   - offer notices (and so their emails) say "quote provided separately"
--     instead of "$null NZD",
--   - changing quote_sent_via counts as an offer edit (edited_at + notice).
-- job_payment_line() already prints no amount when it is null.

begin;

alter table public.bids add column if not exists quote_sent_via text;
alter table public.bids alter column amount drop not null;
alter table public.bids drop constraint if exists bids_separate_quote_check;
alter table public.bids add constraint bids_separate_quote_check check (
  case when pricing_type = 'separate_quote'
    then quote_sent_via in ('email', 'in_person', 'message') and (amount is null or amount > 0)
    else amount is not null and quote_sent_via is null
  end
);

-- "quote provided separately by email" / "$1200 NZD, quote provided separately in person"
create or replace function public.offer_quote_phrase(p_amount numeric, p_via text)
returns text language sql immutable set search_path = public as $$
  select case when p_amount is not null and p_amount > 0 then format('$%s NZD, ', p_amount::text) else '' end
      || 'quote provided separately'
      || case p_via when 'email' then ' by email' when 'in_person' then ' in person' when 'message' then ' by message' else '' end
$$;

-- ── Notices ──────────────────────────────────────────────────────────────
create or replace function public.notify_bid_placed()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_owner uuid;
begin
  select title, requester_id into v_title, v_owner from jobs where id = new.job_id;
  if v_owner is not null and v_owner <> new.provider_id then
    insert into notifications (user_id, type, body, metadata)
    values (
      v_owner,
      'new_bid',
      case when new.pricing_type = 'separate_quote'
        then format('New offer on "%s": %s.', coalesce(v_title, 'your job'), public.offer_quote_phrase(new.amount, new.quote_sent_via))
        else format('New offer of $%s NZD on "%s"', new.amount::text, coalesce(v_title, 'your job')) end,
      jsonb_build_object('job_id', new.job_id)
    );
  end if;
  return new;
exception when others then
  return new;
end;
$$;

create or replace function public.notify_bid_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
begin
  if new.status = old.status then
    return new;
  end if;

  select title into v_title from jobs where id = new.job_id;

  if new.status = 'accepted' then
    insert into notifications (user_id, type, body, metadata)
    values (
      new.provider_id,
      'bid_accepted',
      case when new.pricing_type = 'separate_quote'
        then format('You got the job! Your offer on "%s" (%s) was accepted.', coalesce(v_title, 'a job'), public.offer_quote_phrase(new.amount, new.quote_sent_via))
        else format('You got the job! Your offer of $%s NZD on "%s" was accepted.', new.amount::text, coalesce(v_title, 'a job')) end,
      jsonb_build_object('job_id', new.job_id)
    );
  elsif new.status = 'rejected' and old.status = 'pending' then
    insert into notifications (user_id, type, body, metadata)
    values (
      new.provider_id,
      'bid_rejected',
      format('Your offer on "%s" was not selected this time.', coalesce(v_title, 'a job')),
      jsonb_build_object('job_id', new.job_id)
    );
  end if;

  return new;
exception when others then
  return new;
end;
$$;

-- Same as 20261209090000, plus quote_sent_via.
create or replace function public.bid_terms_changed(o public.bids, n public.bids)
returns boolean language sql immutable set search_path = public as $$
  select n.amount is distinct from o.amount
      or n.message is distinct from o.message
      or n.line_items is distinct from o.line_items
      or n.available_from is distinct from o.available_from
      or n.available_time is distinct from o.available_time
      or n.estimated_duration is distinct from o.estimated_duration
      or n.pricing_type is distinct from o.pricing_type
      or n.materials is distinct from o.materials
      or n.quote_sent_via is distinct from o.quote_sent_via
$$;

create or replace function public.notify_bid_edited()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_job public.jobs%rowtype;
begin
  if new.edited_at is distinct from old.edited_at and new.edited_at is not null then
    select * into v_job from public.jobs where id = new.job_id;
    if found then
      insert into public.notifications (user_id, type, body, metadata)
      values (v_job.requester_id, 'bid_updated',
        case when new.pricing_type = 'separate_quote'
          then format('%s updated their offer on "%s": now %s.',
            coalesce(public.profile_display_name(new.provider_id), 'A provider'), coalesce(v_job.title, 'your job'), public.offer_quote_phrase(new.amount, new.quote_sent_via))
          else format('%s updated their offer on "%s": now $%s NZD.',
            coalesce(public.profile_display_name(new.provider_id), 'A provider'), coalesce(v_job.title, 'your job'), new.amount::text) end,
        jsonb_build_object('job_id', new.job_id, 'bid_id', new.id));
    end if;
  end if;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_bid_edited() from public, anon, authenticated;

-- ── Website edit: same as 20261127090000, plus the separate quote basis ──
CREATE OR REPLACE FUNCTION public.update_pending_job_offer_details(p_offer_id uuid, p_details jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare amount numeric; item jsonb; total numeric:=0; available text; available_at text; offer public.bids%rowtype; job public.jobs%rowtype;
  separate boolean := p_details->>'pricing_type' = 'separate_quote'; via text := nullif(p_details->>'quote_sent_via','');
begin
  perform public.refuse_assistant_token();
 if auth.uid() is null then raise exception 'Sign in first.'; end if;
 select * into offer from public.bids where id=p_offer_id;
 if not found or offer.provider_id is distinct from auth.uid() then raise exception 'This offer is unavailable.'; end if;
 select * into job from public.jobs where id=offer.job_id for update;
 if not found or job.status <> 'open' then raise exception 'This job is no longer open.'; end if;
 select * into offer from public.bids where id=p_offer_id for update;
 if not found or offer.status <> 'pending' or offer.provider_id is distinct from auth.uid() then raise exception 'This offer has changed.'; end if;
 if length(coalesce(p_details->>'message',''))>5000 then raise exception 'Message is too long.'; end if;
 if jsonb_typeof(p_details) is distinct from 'object' or jsonb_typeof(p_details->'line_items') is distinct from 'array' then raise exception 'Invalid offer details.'; end if;
 if separate then
  -- No price lines; an optional positive total; how the quote was sent.
  if jsonb_array_length(p_details->'line_items') <> 0 then raise exception 'A separate quote has no price lines.'; end if;
  if via is null or via not in ('email','in_person','message') then raise exception 'Say how the quote was sent.'; end if;
  if p_details->'amount' is not null and jsonb_typeof(p_details->'amount') <> 'null' then
   if jsonb_typeof(p_details->'amount') <> 'number' then raise exception 'Invalid quote total.'; end if;
   total=(p_details->>'amount')::numeric;
   if total<=0 or total>10000000 then raise exception 'Invalid quote total.'; end if;
  else
   total=null;
  end if;
  if p_details->>'materials' is not null or length(coalesce(p_details->>'estimated_duration',''))>150 then raise exception 'Invalid offer terms.'; end if;
 else
  if via is not null then raise exception 'Invalid offer terms.'; end if;
  if jsonb_array_length(p_details->'line_items') not between 1 and 12 then raise exception 'Add one to twelve price lines.'; end if;
  for item in select * from jsonb_array_elements(p_details->'line_items') loop
   if nullif(trim(item->>'label'),'') is null or length(item->>'label')>120 or jsonb_typeof(item->'amount') is distinct from 'number' then raise exception 'Invalid price line.'; end if;
   amount=(item->>'amount')::numeric;
   if amount<0 or amount>10000000 then raise exception 'Invalid price amount.'; end if;
   total=total+amount;
  end loop;
  if total<=0 or total>10000000 or round(total,2) is distinct from (p_details->>'amount')::numeric then raise exception 'Offer amount must equal price lines.'; end if;
  if coalesce(p_details->>'pricing_type','') not in ('fixed','hourly','per_unit','quote') or (p_details->>'materials' is not null and p_details->>'materials' not in ('included','estimate','quote')) or length(coalesce(p_details->>'estimated_duration',''))>150 then raise exception 'Invalid offer terms.'; end if;
 end if;
 available=nullif(p_details->>'available_from','');
 if available is not null and (available !~ '^\d{4}-\d{2}-\d{2}$' or to_char(available::date,'YYYY-MM-DD')<>available) then raise exception 'Invalid availability date.'; end if;
  available_at=nullif(p_details->>'available_time','');
 if available_at is not null and (available is null or available_at !~ '^([01]\d|2[0-3]):[0-5]\d$') then raise exception 'Invalid availability time.'; end if;
 update public.bids set amount=round(total,2),line_items=case when separate then null else p_details->'line_items' end,message=nullif(trim(p_details->>'message'),''),pricing_type=p_details->>'pricing_type',quote_sent_via=case when separate then via else null end,materials=p_details->>'materials',available_from=available,available_time=available_at::time,estimated_duration=nullif(p_details->>'estimated_duration','') where id=p_offer_id;
end;
$function$;

commit;
