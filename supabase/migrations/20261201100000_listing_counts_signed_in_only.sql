-- Listing view / website-click / performance functions are for signed-in
-- members only. Supabase's default privileges grant EXECUTE on new public
-- functions to anon directly, so "revoke ... from public" in
-- 20261129120000_service_listing_views.sql and
-- 20261201090000_listing_website_handoff.sql left anon able to call them.
-- (Harmless — they skip or refuse signed-out callers — but not intended.)
begin;

revoke execute on function public.record_service_view(uuid) from anon;
revoke execute on function public.record_service_website_click(uuid) from anon;
revoke execute on function public.get_service_listing_performance(uuid) from anon;
revoke execute on function public.get_my_services_performance() from anon;

commit;
