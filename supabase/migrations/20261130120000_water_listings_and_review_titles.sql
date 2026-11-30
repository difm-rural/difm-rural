-- Service listings created on the website were always filed under
-- General Rural Help (the web form had no category picker; fixed in the same
-- release). Re-file the water delivery listings under Water & Drainage so the
-- category filter finds them. Only water service listings still on the
-- default category are touched.
update public.services
   set category = 'Water & Drainage'
 where kind = 'service'
   and category = 'General Rural Help'
   and title ~* '\mwater\M';

-- Listing titles for booking reviews on a public reviews page ("For: <listing>",
-- like job reviews). Members can't read other people's bookings, so this hands
-- back only the title, and only for a booking that has a review and whose
-- listing is still live (the same visibility as the listing itself).
create or replace function public.booking_review_titles(p_booking_ids uuid[])
returns table (booking_id uuid, title text)
language sql
stable
security definer
set search_path = public
as $$
  select b.id, s.title
    from public.bookings b
    join public.services s on s.id = b.service_id
   where b.id = any(p_booking_ids)
     and s.is_active and s.closed_at is null
     and exists (select 1 from public.reviews r where r.booking_id = b.id)
$$;

revoke all on function public.booking_review_titles(uuid[]) from public, anon;
grant execute on function public.booking_review_titles(uuid[]) to authenticated;
