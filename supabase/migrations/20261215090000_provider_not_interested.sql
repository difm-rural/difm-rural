-- "Not interested": a provider can pass on an open job without asking a
-- question first. Reuses job_answer_checks (choice 'not_offering'), which
-- until now needed a question of yours on the job.
--
--   * not_offering: any job that isn't your own, question or not.
--   * no_change ("No change needed" after an answer) still needs a question
--     of yours on the job.
--   * Undo deletes your own row.
--
-- Private: nothing here notifies anyone or is visible to the requester; the
-- select policy stays "your own rows only".

drop policy if exists job_answer_checks_own_insert on public.job_answer_checks;
create policy job_answer_checks_own_insert on public.job_answer_checks
  for insert to authenticated with check (
    provider_id = auth.uid()
    and (
      (choice = 'not_offering'
        and exists (select 1 from public.jobs j where j.id = job_answer_checks.job_id and j.requester_id <> auth.uid()))
      or exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid())
    ));

drop policy if exists job_answer_checks_own_update on public.job_answer_checks;
create policy job_answer_checks_own_update on public.job_answer_checks
  for update to authenticated using (provider_id = auth.uid()) with check (
    provider_id = auth.uid()
    and (
      (choice = 'not_offering'
        and exists (select 1 from public.jobs j where j.id = job_answer_checks.job_id and j.requester_id <> auth.uid()))
      or exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid())
    ));

drop policy if exists job_answer_checks_own_delete on public.job_answer_checks;
create policy job_answer_checks_own_delete on public.job_answer_checks
  for delete to authenticated using (provider_id = auth.uid());

grant select, insert, update, delete on public.job_answer_checks to authenticated;
