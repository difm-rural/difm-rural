-- Fix for 20261215090000_provider_not_interested.sql: "Not interested" was
-- refused for every job. Its policies checked the job in base public.jobs,
-- which only the requester and the accepted provider can read ("Participants
-- read raw jobs"), so for a provider passing on someone else's open job the
-- check was always false. Check the job in jobs_public instead: the job board's
-- own view, so you can pass on any job you can see that isn't yours.
-- Everything else is unchanged: no_change still needs a question of yours.

drop policy if exists job_answer_checks_own_insert on public.job_answer_checks;
create policy job_answer_checks_own_insert on public.job_answer_checks
  for insert to authenticated with check (
    provider_id = auth.uid()
    and (
      (choice = 'not_offering'
        and exists (select 1 from public.jobs_public j where j.id = job_answer_checks.job_id and j.requester_id <> auth.uid()))
      or exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid())
    ));

drop policy if exists job_answer_checks_own_update on public.job_answer_checks;
create policy job_answer_checks_own_update on public.job_answer_checks
  for update to authenticated using (provider_id = auth.uid()) with check (
    provider_id = auth.uid()
    and (
      (choice = 'not_offering'
        and exists (select 1 from public.jobs_public j where j.id = job_answer_checks.job_id and j.requester_id <> auth.uid()))
      or exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid())
    ));
