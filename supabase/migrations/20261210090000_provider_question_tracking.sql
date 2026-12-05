-- My Work Home: track a provider's own questions on jobs.
--
-- 1. job_answer_checks: the provider's choice after an answer to their
--    question. When a requester answers after the provider's offer (or with
--    no offer yet), Home shows "Question answered · make or update your
--    offer" until the offer is made or edited (bids.created_at / edited_at,
--    already stamped) or the provider chooses on the job page:
--      no_change     "No change needed" (they have an offer)
--      not_offering  "Not making an offer" (they have none)
--    checked_at is set by the database. Making an offer later still works.
-- 2. Activity: the answer notice names who answered
--    ("Sam answered your question on "Fence repair""), and carries the
--    question id so the app opens the job at the answer.
-- 3. Activity: asking a question leaves an in-app record for the asker
--    ("You asked a question on "Fence repair""), type question_asked, already
--    read (no badge) and never pushed (send-push IN_APP_ONLY; deploy
--    send-push BEFORE pushing this migration) or emailed (not in the email
--    allowlist).
-- 4. An open job cancelled by the requester: providers with a pending offer
--    or a question on it get the existing job_cancelled notice (it already
--    went only to an accepted provider). Accepted elsewhere is unchanged:
--    pending offers are rejected with the existing bid_rejected notice.

begin;

-- ── 1. "No change needed" ────────────────────────────────────────────────
create table if not exists public.job_answer_checks (
  provider_id uuid not null references public.profiles(id) on delete cascade,
  job_id      uuid not null references public.jobs(id) on delete cascade,
  choice      text not null default 'no_change' check (choice in ('no_change', 'not_offering')),
  checked_at  timestamptz not null default now(),
  primary key (provider_id, job_id)
);
alter table public.job_answer_checks add column if not exists choice text not null default 'no_change';
alter table public.job_answer_checks drop constraint if exists job_answer_checks_choice_check;
alter table public.job_answer_checks add constraint job_answer_checks_choice_check check (choice in ('no_change', 'not_offering'));

alter table public.job_answer_checks enable row level security;

drop policy if exists job_answer_checks_own_select on public.job_answer_checks;
create policy job_answer_checks_own_select on public.job_answer_checks
  for select to authenticated using (provider_id = auth.uid());
drop policy if exists job_answer_checks_own_insert on public.job_answer_checks;
create policy job_answer_checks_own_insert on public.job_answer_checks
  for insert to authenticated with check (
    provider_id = auth.uid()
    -- only on a job where you asked a question
    and exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid()));
drop policy if exists job_answer_checks_own_update on public.job_answer_checks;
create policy job_answer_checks_own_update on public.job_answer_checks
  for update to authenticated using (provider_id = auth.uid()) with check (
    provider_id = auth.uid()
    and exists (select 1 from public.job_questions q where q.job_id = job_answer_checks.job_id and q.asker_id = auth.uid()));

grant select, insert, update on public.job_answer_checks to authenticated;

-- The time is the database's, never the client's.
create or replace function public.stamp_job_answer_check()
returns trigger language plpgsql set search_path = public as $$
begin
  new.checked_at := now();
  return new;
end;
$$;
drop trigger if exists job_answer_checks_stamp on public.job_answer_checks;
create trigger job_answer_checks_stamp before insert or update on public.job_answer_checks
  for each row execute function public.stamp_job_answer_check();

-- ── 2. Answer notice: who answered, and which question ──────────────────
create or replace function public.notify_question_answered()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_title text;
  v_owner uuid;
begin
  select title, requester_id into v_title, v_owner from jobs where id = new.job_id;
  insert into notifications (user_id, type, body, metadata)
  values (
    new.asker_id,
    'question_answered',
    format('%s answered your question on "%s"',
      coalesce(public.profile_display_name(coalesce(new.answered_by, v_owner)), 'The requester'), coalesce(v_title, 'a job')),
    jsonb_build_object('job_id', new.job_id, 'question_id', new.id)
  );
  return new;
exception when others then
  return new;
end;
$$;

-- ── 3. Your own question, in Activity ────────────────────────────────────
create or replace function public.record_question_asked()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_title text;
begin
  if new.asker_id is null then return new; end if;
  select title into v_title from jobs where id = new.job_id;
  insert into notifications (user_id, type, body, metadata, read)
  values (new.asker_id, 'question_asked',
    format('You asked a question on "%s"', coalesce(v_title, 'a job')),
    jsonb_build_object('job_id', new.job_id, 'question_id', new.id), true);
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.record_question_asked() from public, anon, authenticated;

drop trigger if exists job_questions_record_asked on public.job_questions;
create trigger job_questions_record_asked after insert on public.job_questions
  for each row execute function public.record_question_asked();

-- ── 4. Open job cancelled: tell providers with an offer or a question ────
create or replace function public.notify_open_job_cancelled()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_name text := public.profile_display_name(new.requester_id);
begin
  insert into notifications (user_id, type, body, metadata)
  select p.provider_id, 'job_cancelled',
    format('The job "%s" has been cancelled by %s.', coalesce(new.title, 'a job'), coalesce(v_name, 'the requester')),
    jsonb_build_object('job_id', new.id)
  from (
    select provider_id from bids where job_id = new.id and status = 'pending'
    union
    select asker_id from job_questions where job_id = new.id and asker_id is not null
  ) p
  where p.provider_id is distinct from new.requester_id;
  return new;
exception when others then
  return new;
end;
$$;
revoke all on function public.notify_open_job_cancelled() from public, anon, authenticated;

drop trigger if exists jobs_notify_open_cancelled on public.jobs;
create trigger jobs_notify_open_cancelled after update of status on public.jobs
  for each row when (old.status = 'open' and new.status = 'cancelled')
  execute function public.notify_open_job_cancelled();

commit;
