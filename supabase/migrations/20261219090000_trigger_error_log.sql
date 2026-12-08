-- Trigger errors: notification triggers swallow their own errors so a chat
-- message or offer is never blocked, which also hid failures (tester round
-- 9 Dec, item 8b). They now log a row here first and still return new.
--
--   trigger_errors   function, error code, message, row id, time.
--                    Admins read it (current_user_is_admin()); clients can't
--                    write, update or delete it.
--   log_trigger_error(...)  SECURITY DEFINER, called only from triggers;
--                    a failure to log is itself ignored.
--
-- Changed handlers (bodies otherwise identical to their latest migrations):
--   notify_new_message        (20261208110000_status_chat_lines.sql)
--   notify_bid_placed         (20261211090000_offer_separate_quote.sql)
--   notify_bid_status_change  (20261211090000_offer_separate_quote.sql)

begin;

create table if not exists public.trigger_errors (
  id            bigint generated always as identity primary key,
  function_name text not null,
  error_code    text,
  message       text,
  row_id        uuid,
  created_at    timestamptz not null default now()
);
create index if not exists trigger_errors_created_at_idx on public.trigger_errors (created_at desc);

alter table public.trigger_errors enable row level security;
drop policy if exists trigger_errors_admin_select on public.trigger_errors;
create policy trigger_errors_admin_select on public.trigger_errors
  for select to authenticated using (public.current_user_is_admin());
revoke all on public.trigger_errors from public, anon, authenticated;
grant select on public.trigger_errors to authenticated;

create or replace function public.log_trigger_error(p_function text, p_code text, p_message text, p_row_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.trigger_errors (function_name, error_code, message, row_id)
  values (p_function, p_code, left(p_message, 2000), p_row_id);
exception when others then
  -- Logging must never be the thing that breaks a write.
  null;
end;
$$;
revoke all on function public.log_trigger_error(text, text, text, uuid) from public, anon, authenticated;

create or replace function public.notify_new_message()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name  text;
  v_title text;
begin
  if new.job_id is not null and public.is_job_event_line(new.content) then
    return new;
  end if;
  select full_name into v_name from profiles where id = new.sender_id;
  if new.service_id is not null then
    select title into v_title from services where id = new.service_id;
    insert into notifications (user_id, type, body, metadata)
    values (
      new.receiver_id,
      'new_message',
      format('New message from %s about "%s"', coalesce(v_name, 'someone'), coalesce(v_title, 'a listing')),
      jsonb_build_object('service_id', new.service_id, 'sender_id', new.sender_id)
    );
  else
    select title into v_title from jobs where id = new.job_id;
    insert into notifications (user_id, type, body, metadata)
    values (
      new.receiver_id,
      'new_message',
      format('New message from %s about "%s"', coalesce(v_name, 'someone'), coalesce(v_title, 'a job')),
      jsonb_build_object('job_id', new.job_id, 'sender_id', new.sender_id)
    );
  end if;
  return new;
exception when others then
  -- Never block the write; keep a record so a failure is visible.
  perform public.log_trigger_error('notify_new_message', sqlstate, sqlerrm, new.id);
  return new;
end;
$$;

create or replace function public.notify_bid_placed()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
  v_owner uuid;
begin
  select title, requester_id into v_title, v_owner from jobs where id = new.job_id;
  if v_owner is not null and v_owner <> new.provider_id then
    insert into notifications (user_id, type, body, metadata)
    values (
      v_owner,
      'new_bid',
      case when new.pricing_type = 'separate_quote'
        then format('New offer on "%s": %s.', coalesce(v_title, 'your job'), public.offer_quote_phrase(new.amount, new.quote_sent_via))
        else format('New offer of $%s NZD on "%s"', new.amount::text, coalesce(v_title, 'your job')) end,
      jsonb_build_object('job_id', new.job_id)
    );
  end if;
  return new;
exception when others then
  -- Never block the write; keep a record so a failure is visible.
  perform public.log_trigger_error('notify_bid_placed', sqlstate, sqlerrm, new.id);
  return new;
end;
$$;

create or replace function public.notify_bid_status_change()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_title text;
begin
  if new.status = old.status then
    return new;
  end if;

  select title into v_title from jobs where id = new.job_id;

  if new.status = 'accepted' then
    insert into notifications (user_id, type, body, metadata)
    values (
      new.provider_id,
      'bid_accepted',
      case when new.pricing_type = 'separate_quote'
        then format('You got the job! Your offer on "%s" (%s) was accepted.', coalesce(v_title, 'a job'), public.offer_quote_phrase(new.amount, new.quote_sent_via))
        else format('You got the job! Your offer of $%s NZD on "%s" was accepted.', new.amount::text, coalesce(v_title, 'a job')) end,
      jsonb_build_object('job_id', new.job_id)
    );
  elsif new.status = 'rejected' and old.status = 'pending' then
    insert into notifications (user_id, type, body, metadata)
    values (
      new.provider_id,
      'bid_rejected',
      format('Your offer on "%s" was not selected this time.', coalesce(v_title, 'a job')),
      jsonb_build_object('job_id', new.job_id)
    );
  end if;

  return new;
exception when others then
  -- Never block the write; keep a record so a failure is visible.
  perform public.log_trigger_error('notify_bid_status_change', sqlstate, sqlerrm, new.id);
  return new;
end;
$$;

commit;
