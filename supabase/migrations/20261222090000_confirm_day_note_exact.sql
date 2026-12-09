-- Fence-job test (10 Dec): the confirm message said "(the day you asked for)"
-- for any day inside a requested date range, so a provider choosing the
-- 12th of an 8–20 Dec window read as if Rita had asked for the 12th.
-- Now the suffix is only added when the chosen day IS the requested day (a
-- specific date, or a one-day range). Inside a longer range: nothing extra.
-- Outside it: the "Note: that's …, not the … you asked for." line, as before.
-- Same signature; confirm_job (20261118200000) calls it unchanged. Mirrors
-- arrivalDayNote() in shared/requestedDate.ts.

create or replace function public.job_requested_day_note(
  p_schedule_type text,
  p_scheduled_date text,
  p_date_from date,
  p_date_to date,
  p_day date,
  out suffix text,
  out line text
)
language plpgsql
immutable
as $$
declare
  v_type text := lower(btrim(coalesce(p_schedule_type, '')));
  v_from date;
  v_to date;
  v_asked text;
begin
  suffix := '';
  line := '';
  if p_day is null then return; end if;

  -- Rows saved before schedule_type existed: infer it from the dates.
  if v_type = '' then
    v_type := case when p_scheduled_date is not null then 'specific'
                   when p_date_from is not null or p_date_to is not null then 'range'
                   else 'flexible' end;
  end if;

  if v_type = 'specific' and p_scheduled_date ~ '^\d{4}-\d{2}-\d{2}' then
    begin
      if length(p_scheduled_date) = 10 then
        v_from := p_scheduled_date::date;
      else
        v_from := (p_scheduled_date::timestamptz at time zone 'Pacific/Auckland')::date;
      end if;
    exception when others then
      return; -- not a real date: treat as flexible
    end;
    v_to := v_from;
  elsif v_type = 'range' and p_date_from is not null and p_date_to is not null and p_date_from <= p_date_to then
    v_from := p_date_from;
    v_to := p_date_to;
  else
    return;
  end if;

  if p_day between v_from and v_to then
    if v_from = v_to then
      suffix := ' (the day you asked for)';
    end if;
    return;
  end if;


  v_asked := case
    when v_from = v_to then to_char(v_from, 'Dy FMDD Mon')
    when date_trunc('month', v_from) = date_trunc('month', v_to)
      then to_char(v_from, 'FMDD') || '–' || to_char(v_to, 'FMDD Mon')
    else to_char(v_from, 'FMDD Mon') || ' – ' || to_char(v_to, 'FMDD Mon') end;
  line := format('Note: that''s %s, not the %s you asked for.', to_char(p_day, 'Dy FMDD Mon'), v_asked);
end;
$$;
revoke all on function public.job_requested_day_note(text, text, date, date, date) from public, anon;
grant execute on function public.job_requested_day_note(text, text, date, date, date) to authenticated;
