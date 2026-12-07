-- Server-side checks for editing/removing your own question
-- (20261213090000_question_edit_remove.sql). Runs against the linked dev
-- database and changes nothing: everything happens inside one DO block that
-- always ends by raising, so the whole transaction rolls back.
--
--   npx supabase db query --linked -f tests/db/question_edit_remove_check.sql
--
-- Success is the error "QUESTION_EDIT_REMOVE_CHECKS_PASSED (n checks)".
-- Any other error names the check that failed.
do $$
declare
  v_job   uuid;
  v_owner uuid;
  v_asker uuid;
  v_other uuid;
  v_admin uuid;
  q_old   uuid;  -- posted 10 minutes ago
  q_new   uuid;  -- posted just now
  q_ans   uuid;  -- answered
  r       record;
  n       int;
  checks  int := 0;
  failed  boolean;
  procedure_as text;
begin
  -- Some open job, its owner, two other people and an admin.
  select j.id, j.requester_id into v_job, v_owner from public.jobs j
   where j.status = 'open' and j.requester_id is not null order by j.created_at desc limit 1;
  if v_job is null then raise exception 'setup: no open job on this database'; end if;
  select id into v_asker from public.profiles where id <> v_owner and not is_admin order by created_at limit 1;
  select id into v_other from public.profiles where id not in (v_owner, v_asker) and not is_admin order by created_at limit 1;
  select id into v_admin from public.profiles where is_admin and id not in (v_owner, v_asker, v_other) limit 1;
  if v_admin is null then
    select id into v_admin from public.profiles where id not in (v_owner, v_asker, v_other) order by created_at limit 1;
    update public.profiles set is_admin = true where id = v_admin;  -- rolled back
  end if;

  insert into public.job_questions (job_id, asker_id, question, created_at)
    values (v_job, v_asker, 'Old question?', now() - interval '10 minutes') returning id into q_old;
  insert into public.job_questions (job_id, asker_id, question)
    values (v_job, v_asker, 'New question?') returning id into q_new;
  insert into public.job_questions (job_id, asker_id, question, answer, answered_at)
    values (v_job, v_asker, 'Answered question?', 'Yes', now()) returning id into q_ans;

  -- ── as the asker ──────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_asker, 'role', 'authenticated')::text, true);
  set local role authenticated;

  -- 1. Edit after the 5-minute window → saved, labelled edited.
  perform public.edit_job_question(q_old, '  Old question, edited?  ');
  select question, edited_at into r from public.job_questions_public where id = q_old;
  if r.question <> 'Old question, edited?' or r.edited_at is null then raise exception 'check 1: late edit not saved/labelled'; end if;
  checks := checks + 1;

  -- 2. Edit within 5 minutes → saved, not labelled.
  perform public.edit_job_question(q_new, 'New question, fixed?');
  select question, edited_at into r from public.job_questions_public where id = q_new;
  if r.question <> 'New question, fixed?' or r.edited_at is not null then raise exception 'check 2: quick edit labelled or not saved'; end if;
  checks := checks + 1;

  -- 3. Editing an answered question is blocked.
  failed := false;
  begin perform public.edit_job_question(q_ans, 'Changed?'); exception when others then failed := true; end;
  if not failed then raise exception 'check 3: answered question was editable'; end if;
  checks := checks + 1;

  -- 4. Direct table updates of the text / edited_at / removed_at are blocked.
  failed := false;
  begin update public.job_questions set question = 'Sneaky' where id = q_new; get diagnostics n = row_count; failed := n = 0;
  exception when others then failed := true; end;
  if not failed then raise exception 'check 4: direct update of question text allowed'; end if;
  checks := checks + 1;

  -- 5. Empty and over-long text are rejected.
  failed := false;
  begin perform public.edit_job_question(q_new, '   '); exception when others then failed := true; end;
  if not failed then raise exception 'check 5a: empty edit allowed'; end if;
  failed := false;
  begin perform public.edit_job_question(q_new, repeat('x', 2001)); exception when others then failed := true; end;
  if not failed then raise exception 'check 5b: 2001-character edit allowed'; end if;
  checks := checks + 1;

  -- ── as someone else ───────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_other, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.edit_job_question(q_new, 'Not mine'); exception when others then failed := true; end;
  if not failed then raise exception 'check 6a: another user edited the question'; end if;
  failed := false;
  begin perform public.remove_job_question(q_new); exception when others then failed := true; end;
  if not failed then raise exception 'check 6b: another user removed the question'; end if;
  checks := checks + 1;

  -- ── as the job owner: can't edit or remove a question they didn't ask ──
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  failed := false;
  begin perform public.remove_job_question(q_old); exception when others then failed := true; end;
  if not failed then raise exception 'check 7: job owner removed someone else''s question'; end if;
  checks := checks + 1;

  -- ── the asker removes the answered question ───────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_asker, 'role', 'authenticated')::text, true);
  select count(*) into n from public.job_questions where job_id = v_job;
  perform public.remove_job_question(q_ans);
  -- 8. The count (base table) drops by one.
  if (select count(*) from public.job_questions where job_id = v_job) <> n - 1 then raise exception 'check 8: count did not drop'; end if;
  checks := checks + 1;

  -- ── the job owner reads ───────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
  -- 9. Placeholder: no text, author or answer; still in place.
  select * into r from public.job_questions_public where id = q_ans;
  if r.id is null or r.removed_at is null or r.question is not null or r.asker_id is not null or r.answer is not null or r.answered_at is not null
  then raise exception 'check 9: removed question leaks text/author/answer'; end if;
  checks := checks + 1;
  -- 10. Edited label visible to the poster.
  if (select edited_at from public.job_questions_public where id = q_old) is null then raise exception 'check 10: poster cannot see edited'; end if;
  checks := checks + 1;
  -- 11. The poster can't answer the removed question.
  update public.job_questions set answer = 'Late answer' where id = q_ans; get diagnostics n = row_count;
  if n <> 0 then raise exception 'check 11: removed question was answerable'; end if;
  checks := checks + 1;
  -- 11b. Someone who isn't an admin (here the asker) can't read history.
  perform set_config('request.jwt.claims', json_build_object('sub', v_asker, 'role', 'authenticated')::text, true);
  if exists (select 1 from public.question_edits where question_id in (q_old, q_new, q_ans)) then raise exception 'check 11b: non-admin read edit history'; end if;
  checks := checks + 1;

  -- ── anon ──────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
  -- 12. Anonymous readers see the placeholder only, and can't call the RPCs.
  if (select question from public.job_questions_public where id = q_ans) is not null then raise exception 'check 12a: anon sees removed text'; end if;
  if exists (select 1 from public.job_questions where id = q_ans) then raise exception 'check 12b: anon reads removed row from base table'; end if;
  failed := false;
  begin perform public.remove_job_question(q_new); exception when others then failed := true; end;
  if not failed then raise exception 'check 12c: anon removed a question'; end if;
  checks := checks + 1;

  -- ── admin ─────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;
  -- 13. History: both edits (old text) and the removal (removed text).
  if (select count(*) from public.question_edits where question_id = q_old and kind = 'edit' and old_body = 'Old question?') <> 1
     or (select count(*) from public.question_edits where question_id = q_new and kind = 'edit' and old_body = 'New question?') <> 1
     or (select count(*) from public.question_edits where question_id = q_ans and kind = 'remove' and old_body = 'Answered question?') <> 1
  then raise exception 'check 13: admin cannot see full history'; end if;
  checks := checks + 1;

  -- 14. No notification for the edits or the removal (only the inserts above).
  reset role;
  if exists (select 1 from public.notifications where created_at = now() and type in ('question_answered')
             and metadata->>'question_id' in (q_old::text, q_new::text, q_ans::text))
  then raise exception 'check 14: removal/edit sent an answer notice'; end if;
  select count(*) into n from public.notifications where created_at = now() and type = 'new_question' and user_id = v_owner and metadata->>'job_id' = v_job::text;
  if n > 3 then raise exception 'check 14b: an edit re-notified the poster (% new_question rows)', n; end if;
  checks := checks + 1;

  raise exception 'QUESTION_EDIT_REMOVE_CHECKS_PASSED (% checks)', checks;
end;
$$;
