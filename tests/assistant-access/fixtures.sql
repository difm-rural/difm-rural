-- Negative controls exercise the gate itself, not just the current schema.
begin;
create table public.guard_fixture(id uuid);
alter table public.guard_fixture enable row level security;
revoke all on public.guard_fixture from public,anon,authenticated;
grant select on public.guard_fixture to authenticated;
create policy owner_only on public.guard_fixture for select using (id=auth.uid());
create policy "Assistants cannot read" on public.guard_fixture as restrictive for select using (true);
create policy other_role on public.guard_fixture as restrictive for all to anon using (not public.is_assistant_token());
create function public.guard_fixture_rpc() returns void language plpgsql security definer as $$
begin
 -- perform public.refuse_assistant_token();
 return;
end $$;
create function public.guard_fixture_rpc(integer) returns integer language sql as 'select $1';
do $$
begin
 if (select count(*) from pg_temp.assistant_gaps where problem like '%guard_fixture%')<>3 then
  raise exception 'Gate missed an owner-only table, a comment-only guard, or an overload';
 end if;
end $$;
create policy assistant_guard on public.guard_fixture as restrictive for all to public
 using (not public.is_assistant_token()) with check (not public.is_assistant_token());
create or replace function public.guard_fixture_rpc() returns void language plpgsql security definer as $$
begin
 perform public.refuse_assistant_token();
 return;
end $$;
revoke all on function public.guard_fixture_rpc(integer) from public,anon,authenticated;
do $$
begin
 if exists(select from pg_temp.assistant_gaps where problem like '%guard_fixture%') then
  raise exception 'Gate rejected protected fixtures';
 end if;
end $$;
alter table public.guard_fixture disable row level security;
do $$ begin
 if not exists(select from pg_temp.assistant_gaps where problem like '%guard_fixture%') then
  raise exception 'Gate missed disabled RLS';
 end if;
end $$;
alter table public.guard_fixture enable row level security;
grant truncate on public.guard_fixture to authenticated;
do $$ begin
 if not exists(select from pg_temp.assistant_gaps where problem like '%guard_fixture%') then
  raise exception 'Gate missed TRUNCATE';
 end if;
end $$;
revoke truncate on public.guard_fixture from authenticated;
alter policy assistant_guard on public.guard_fixture with check (true);
create or replace function public.guard_fixture_rpc() returns void language plpgsql security definer as $$
begin
 return;
 perform public.refuse_assistant_token();
end $$;
do $$
begin
 if (select count(*) from pg_temp.assistant_gaps where problem like '%guard_fixture%')<>2 then
  raise exception 'Gate missed an unsafe WITH CHECK or late refusal';
 end if;
end $$;
rollback;
