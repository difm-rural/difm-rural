-- Home mode (My Property / My Work) synced between the phone and the web
-- console. Only the Home toggle writes it; the latest choice wins.
-- RLS: the existing "Users can manage own preferences" policy
-- (USING auth.uid() = user_id, all commands) already covers these columns.
alter table public.user_preferences
  add column if not exists home_mode text,
  add column if not exists home_mode_updated_at timestamptz;

alter table public.user_preferences
  drop constraint if exists user_preferences_home_mode_check;
alter table public.user_preferences
  add constraint user_preferences_home_mode_check
  check (home_mode in ('property', 'work'));

-- Latest wins, even when a device pushes an older offline choice late: an
-- update carrying an older (or no) time keeps the saved mode. Updates that
-- don't touch the mode (last_seen_at, …) carry the same time and pass through.
create or replace function public.keep_latest_home_mode()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.home_mode_updated_at is not null
     and (new.home_mode_updated_at is null or new.home_mode_updated_at < old.home_mode_updated_at) then
    new.home_mode := old.home_mode;
    new.home_mode_updated_at := old.home_mode_updated_at;
  end if;
  return new;
end;
$$;

drop trigger if exists user_preferences_keep_latest_home_mode on public.user_preferences;
create trigger user_preferences_keep_latest_home_mode
  before update on public.user_preferences
  for each row execute function public.keep_latest_home_mode();
