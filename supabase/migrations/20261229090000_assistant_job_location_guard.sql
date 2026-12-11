-- Connected AI assistants (OAuth assistant tokens, the read-only rc-mcp
-- connector) never receive an exact job location from the database, the same
-- rule bookings got in 20261228090000. The connector's own town trim
-- (shared/aiConnector.ts jobArea) stays as a second layer.
--
-- Before: a requester's (or accepted provider's) assistant token could read
-- that member's exact job address, GPS, location note and area polygon, both
-- from jobs_public (can_see_job_location was true for them) and from raw jobs
-- rows ("Participants read raw jobs").
-- After:
--   * can_see_job_location is false for an assistant token, so jobs_public
--     gives it the area only (locality + 2 dp point, or nothing when hidden),
--     exactly what any other non-participant sees.
--   * Raw jobs rows are not readable with an assistant token at all. No live
--     select policy on the tables the connector reads (bids, job_questions,
--     messages, bookings, ...) looks up raw jobs rows, and the connector reads
--     jobs only through jobs_public (tests/location-privacy.test.mjs).
-- Members' own app/web sessions are unchanged.
begin;

create or replace function public.can_see_job_location(p_job_id uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select not public.is_assistant_token() and exists(select 1 from public.jobs j where j.id=p_job_id and public.can_view_job(j.id)
  and (j.requester_id=auth.uid() or public.job_awarded_to(j.id,auth.uid())
    or public.current_user_is_admin() or auth.role()='service_role'));
$$;

drop policy if exists "Assistants cannot read raw jobs" on public.jobs;
create policy "Assistants cannot read raw jobs" on public.jobs
 as restrictive for select to public using (not public.is_assistant_token());

commit;
