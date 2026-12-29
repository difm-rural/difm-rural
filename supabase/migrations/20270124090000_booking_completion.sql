-- Optional notes belong only to the two participants, never the listing.
create table public.booking_completions (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  note text not null check (length(note) between 1 and 1000)
);
alter table public.booking_completions enable row level security;
revoke all on public.booking_completions from public, anon, authenticated;
grant select on public.booking_completions to authenticated;
create policy participants on public.booking_completions for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id
                 and auth.uid() in (b.requester_id, b.provider_id)));
create policy no_assistants on public.booking_completions as restrictive for all
  using (not public.is_assistant_token()) with check (not public.is_assistant_token());

-- Keep a single agreed price, with the existing price history and notification.
-- The date, optional note and price must succeed together. No receipt is implied.
create function public.finish_booking(p_booking uuid, p_day date, p_note text, p_total numeric, p_agreed boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  b record;
begin
  perform public.refuse_assistant_token();
  select * into b from public.bookings where id = p_booking for update;
  if not found or auth.uid() is null or b.provider_id is distinct from auth.uid()
     or b.status not in ('confirmed','in_progress') or p_day is null
     or exists (select 1 from public.services where id=b.service_id and kind='grazing') then
    raise exception 'This booking cannot be completed here.';
  end if;
  if p_total is not null then
    if p_agreed is not true or p_total <= 0 or p_total >= 1000000 or p_total <> round(p_total,2) then
      raise exception 'Check the agreed booking total.';
    end if;
    if b.agreed_price is distinct from p_total then
      perform public.set_booking_agreed_price(p_booking, p_total, b.agreed_price_note, b.agreed_price_materials_included);
    end if;
  end if;
  if nullif(btrim(p_note),'') is not null then
    insert into public.booking_completions(booking_id,note) values(p_booking,btrim(p_note));
  end if;
  update public.bookings set status='completed', work_done_on=p_day where id=p_booking;
  if not found then raise exception 'Booking changed. Refresh and try again.'; end if;
end;
$$;
revoke all on function public.finish_booking(uuid,date,text,numeric,boolean) from public, anon;
grant execute on function public.finish_booking(uuid,date,text,numeric,boolean) to authenticated;
