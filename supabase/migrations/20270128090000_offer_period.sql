begin;

-- A time of day is a suggestion, independent of the optional date. Preserve
-- legacy clock times and leave exact arrival confirmation to work_schedules.
alter table public.bids add column available_period text
  check (available_period is null or
    (available_period in ('Morning','Midday','Afternoon') and available_time is null));

create or replace function public.bid_terms_changed(o public.bids, n public.bids)
returns boolean language plpgsql stable set search_path = '' as $$
begin
  perform public.refuse_assistant_token();
  return n.amount is distinct from o.amount
      or n.message is distinct from o.message
      or n.line_items is distinct from o.line_items
      or n.available_from is distinct from o.available_from
      or n.available_period is distinct from o.available_period
      or n.available_time is distinct from o.available_time
      or n.estimated_duration is distinct from o.estimated_duration
      or n.pricing_type is distinct from o.pricing_type
      or n.materials is distinct from o.materials
      or n.quote_sent_via is distinct from o.quote_sent_via;
end $$;

CREATE OR REPLACE FUNCTION public.update_pending_job_offer_details(p_offer_id uuid, p_details jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare amount numeric; item jsonb; total numeric; available text; available_at text; offer public.bids; job public.jobs;
  separate boolean; via text;
begin
  perform public.refuse_assistant_token();
  total := 0;
  separate := p_details->>'pricing_type' = 'separate_quote';
  via := nullif(p_details->>'quote_sent_via','');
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
 update public.bids set amount=round(total,2),line_items=case when separate then null else p_details->'line_items' end,message=nullif(trim(p_details->>'message'),''),pricing_type=p_details->>'pricing_type',quote_sent_via=case when separate then via else null end,materials=p_details->>'materials',available_from=available,available_time=available_at::time,
   available_period=case when p_details ? 'available_period' then nullif(p_details->>'available_period','')
     when available_at is null then offer.available_period end,
   estimated_duration=nullif(p_details->>'estimated_duration','') where id=p_offer_id;
end;
$function$;

commit;
