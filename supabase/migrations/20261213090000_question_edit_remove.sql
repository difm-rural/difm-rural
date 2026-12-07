-- Edit or remove your own question on a job.
--
-- 1. job_questions gains edited_at and removed_at. Rows are never deleted by
--    this feature: removing a question only stamps removed_at.
-- 2. question_edits keeps the earlier text (and the text of a removed
--    question), readable by admins only. Rows are written only by the RPCs.
-- 3. edit_job_question / remove_job_question (SECURITY DEFINER) are the only
--    way to change a question's text or remove it:
--      - only the question's author;
--      - edit only while the question has no answer and isn't removed;
--      - remove at any time (once).
--    An edit within 5 minutes of posting is saved (and kept in history) but
--    doesn't set edited_at, so it isn't labelled "edited".
--    The update-rules trigger still blocks every other change to the
--    question, edited_at or removed_at, and answering a removed question.
-- 4. Reads: base job_questions now returns only questions that aren't removed,
--    so every existing count (unanswered questions on Home, Activity, My jobs,
--    the web console and the AI connector) drops removed ones without code
--    changes. job_questions_public returns every question in its place; a
--    removed one has no text, author or answer (only id, job_id, created_at,
--    removed_at), so the app can show "A question was removed".
-- 5. Notifications: none are added. Editing doesn't insert a row, so the
--    new_question trigger (insert only) doesn't fire again; removing doesn't
--    change the answer, so question_answered doesn't fire either.

begin;

-- ── 1. Columns ───────────────────────────────────────────────────────────
alter table public.job_questions add column if not exists edited_at  timestamptz;
alter table public.job_questions add column if not exists removed_at timestamptz;

-- ── 2. History ───────────────────────────────────────────────────────────
create table if not exists public.question_edits (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.job_questions(id) on delete cascade,
  old_body    text not null,
  kind        text not null default 'edit' check (kind in ('edit', 'remove')),
  edited_at   timestamptz not null default now()
);
create index if not exists question_edits_question_id_idx on public.question_edits (question_id, edited_at);

alter table public.question_edits enable row level security;
drop policy if exists question_edits_admin_select on public.question_edits;
create policy question_edits_admin_select on public.question_edits
  for select to authenticated using (public.current_user_is_admin());
revoke all on public.question_edits from anon, authenticated;
grant select on public.question_edits to authenticated;

-- ── 3. Update rules: text, edited_at and removed_at change only via the RPCs ─
create or replace function public.enforce_job_question_update_rules()
returns trigger language plpgsql as $$
begin
  -- Service-role / SQL-editor sessions are not subject to these rules.
  if auth.uid() is null then
    return new;
  end if;

  if new.job_id        is distinct from old.job_id
     or new.asker_id   is distinct from old.asker_id
     or new.created_at is distinct from old.created_at
  then
    raise exception 'Only the answer can be changed on a question';
  end if;

  if (new.question     is distinct from old.question
      or new.edited_at  is distinct from old.edited_at
      or new.removed_at is distinct from old.removed_at)
     and coalesce(current_setting('app.job_question_author_change', true), '') <> 'on'
  then
    raise exception 'Only the answer can be changed on a question';
  end if;

  if old.removed_at is not null
     and (new.answer is distinct from old.answer
          or new.answered_by is distinct from old.answered_by
          or new.answered_at is distinct from old.answered_at)
  then
    raise exception 'This question was removed';
  end if;

  return new;
end;
$$;

create or replace function public.edit_job_question(p_question_id uuid, p_question text)
returns public.job_questions
language plpgsql security definer set search_path = public as $$
declare
  v_row  public.job_questions;
  v_body text := btrim(coalesce(p_question, ''));
begin
  if auth.uid() is null or public.is_assistant_token() then
    raise exception 'Sign in to edit your question' using errcode = '42501';
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    raise exception 'Write a question of up to 2,000 characters.' using errcode = '22023';
  end if;

  select * into v_row from public.job_questions where id = p_question_id for update;
  if not found or v_row.asker_id is distinct from auth.uid() then
    raise exception 'Only the person who asked can edit this question.' using errcode = '42501';
  end if;
  if v_row.removed_at is not null then
    raise exception 'This question was removed.' using errcode = '22023';
  end if;
  if v_row.answer is not null then
    raise exception 'This question has been answered, so it can''t be edited.' using errcode = '22023';
  end if;
  if v_body = v_row.question then
    return v_row;
  end if;

  insert into public.question_edits (question_id, old_body, kind) values (v_row.id, v_row.question, 'edit');

  perform set_config('app.job_question_author_change', 'on', true);
  update public.job_questions
     set question  = v_body,
         -- Quick fixes within 5 minutes of posting aren't labelled "edited".
         edited_at = case when now() > v_row.created_at + interval '5 minutes' then now() else edited_at end
   where id = v_row.id
  returning * into v_row;
  perform set_config('app.job_question_author_change', 'off', true);
  return v_row;
end;
$$;

create or replace function public.remove_job_question(p_question_id uuid)
returns public.job_questions
language plpgsql security definer set search_path = public as $$
declare
  v_row public.job_questions;
begin
  if auth.uid() is null or public.is_assistant_token() then
    raise exception 'Sign in to remove your question' using errcode = '42501';
  end if;

  select * into v_row from public.job_questions where id = p_question_id for update;
  if not found or v_row.asker_id is distinct from auth.uid() then
    raise exception 'Only the person who asked can remove this question.' using errcode = '42501';
  end if;
  if v_row.removed_at is not null then
    return v_row;
  end if;

  -- Admins keep the removed text; the public row loses it via the view.
  insert into public.question_edits (question_id, old_body, kind) values (v_row.id, v_row.question, 'remove');

  perform set_config('app.job_question_author_change', 'on', true);
  update public.job_questions set removed_at = now() where id = v_row.id returning * into v_row;
  perform set_config('app.job_question_author_change', 'off', true);
  return v_row;
end;
$$;

revoke all on function public.edit_job_question(uuid, text) from public, anon;
revoke all on function public.remove_job_question(uuid)     from public, anon;
grant execute on function public.edit_job_question(uuid, text) to authenticated;
grant execute on function public.remove_job_question(uuid)     to authenticated;

-- ── 4. Reads ─────────────────────────────────────────────────────────────
-- The base table hides removed questions from everyone (service role aside).
drop policy if exists "Anyone can view questions" on public.job_questions;
drop policy if exists "Anyone can view questions that aren't removed" on public.job_questions;
create policy "Anyone can view questions that aren't removed" on public.job_questions
  for select using (removed_at is null);

-- Every question in its place; a removed one is only a placeholder. Like
-- profiles_public this is a curated column list over a table anyone could
-- already read, so it runs as its owner to include the removed stubs.
create or replace view public.job_questions_public
  with (security_invoker = false) as
  select
    q.id,
    q.job_id,
    case when q.removed_at is null then q.asker_id    end as asker_id,
    case when q.removed_at is null then q.question    end as question,
    case when q.removed_at is null then q.answer      end as answer,
    case when q.removed_at is null then q.answered_by end as answered_by,
    case when q.removed_at is null then q.answered_at end as answered_at,
    q.created_at,
    case when q.removed_at is null then q.edited_at   end as edited_at,
    q.removed_at
  from public.job_questions q;

revoke all on public.job_questions_public from public, anon, authenticated;
grant select on public.job_questions_public to anon, authenticated;

commit;
