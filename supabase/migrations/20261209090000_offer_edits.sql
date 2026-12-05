-- Tester feedback (item 15): editing an offer left no marker and it was
-- unclear whether the requester heard about it. Offers can be edited from the
-- app (a direct update) and the website (update_pending_job_offer_details), so
-- this is done once, in the database:
--   - bids.edited_at is stamped when a pending offer's terms change,
--   - the requester gets a bid_updated notice with the new amount.
-- Payment and status changes are not edits.

begin;

alter table public.bids add column if not exists edited_at timestamptz;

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
$$;

create or replace function public.stamp_bid_edited()
returns trigger language plpgsql set search_path = public as $$
begin
  if old.status = 'pending' and new.status = 'pending' and public.bid_terms_changed(old, new) then
    new.edited_at := now();
  else
    new.edited_at := old.edited_at;   -- clients can't set it themselves
  end if;
  return new;
end;
$$;

drop trigger if exists bids_stamp_edited on public.bids;
create trigger bids_stamp_edited before update on public.bids
  for each row execute function public.stamp_bid_edited();

create or replace function public.notify_bid_edited()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_job public.jobs%rowtype;
begin
  if new.edited_at is distinct from old.edited_at and new.edited_at is not null then
    select * into v_job from public.jobs where id = new.job_id;
    if found then
      insert into public.notifications (user_id, type, body, metadata)
      values (v_job.requester_id, 'bid_updated',
        format('%s updated their offer on "%s": now $%s NZD.',
          coalesce(public.profile_display_name(new.provider_id), 'A provider'), coalesce(v_job.title, 'your job'), new.amount::text),
        jsonb_build_object('job_id', new.job_id, 'bid_id', new.id));
    end if;
  end if;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_bid_edited() from public, anon, authenticated;

drop trigger if exists bids_notify_edited on public.bids;
create trigger bids_notify_edited after update on public.bids
  for each row execute function public.notify_bid_edited();

commit;
