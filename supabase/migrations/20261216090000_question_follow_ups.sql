-- Follow-ups under your own question.
--
-- 1. job_questions.parent_id: a follow-up points at the question it follows.
--    One level only: a follow-up's parent is always a top-level question.
-- 2. Insert rules (trigger, so they hold for every client): the parent is on
--    the same job, isn't removed, isn't itself a follow-up, and was asked by
--    the person posting the follow-up. The existing insert policy already
--    makes asker_id = auth.uid(), so only the original asker can follow up.
-- 3. parent_id never changes after insert (update-rules trigger).
-- 4. job_questions_public gains parent_id (appended, so the view is replaced
--    in place); a removed follow-up keeps its place like any question.
--
-- "Awaiting answer": a follow-up is an ordinary unanswered row, so the
-- requester answers it like any question and every unanswered count (Home,
-- Manage job, the web console) picks it up with no further change. The parent
-- keeps its own answer. Notifications are unchanged: the existing insert
-- triggers tell the requester (new_question) and record it for the asker.

begin;

alter table public.job_questions
  add column if not exists parent_id uuid references public.job_questions(id) on delete cascade;
create index if not exists job_questions_parent_id_idx on public.job_questions (parent_id) where parent_id is not null;

-- ── Insert rules for follow-ups ──────────────────────────────────────────
-- SECURITY DEFINER so a removed parent (hidden from the caller by RLS) is
-- still found and refused with a clear message.
create or replace function public.enforce_job_question_follow_up()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_parent public.job_questions;
begin
  if new.parent_id is null then
    return new;
  end if;
  select * into v_parent from public.job_questions where id = new.parent_id;
  if not found or v_parent.job_id is distinct from new.job_id then
    raise exception 'A follow-up must be on the same job as your question.' using errcode = '22023';
  end if;
  if v_parent.parent_id is not null then
    raise exception 'Add your follow-up under the original question.' using errcode = '22023';
  end if;
  if v_parent.removed_at is not null then
    raise exception 'That question was removed.' using errcode = '22023';
  end if;
  if v_parent.asker_id is distinct from new.asker_id then
    raise exception 'Only the person who asked can add a follow-up.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists job_questions_follow_up_rules on public.job_questions;
create trigger job_questions_follow_up_rules before insert on public.job_questions
  for each row execute function public.enforce_job_question_follow_up();

-- ── Update rules: as 20261213090000, plus parent_id is fixed ─────────────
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
     or new.parent_id  is distinct from old.parent_id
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

-- ── Reads: same view, parent_id appended ─────────────────────────────────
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
    q.removed_at,
    q.parent_id
  from public.job_questions q;

revoke all on public.job_questions_public from public, anon, authenticated;
grant select on public.job_questions_public to anon, authenticated;

commit;
