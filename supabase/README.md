# Supabase schema & migrations

## How the schema is managed

The database was originally built by hand in the Supabase SQL editor, with
the DDL scattered across `src/lib/*.sql`. Those files captured the *changes*
but never the base tables (`jobs`, `profiles`, `bids`, `messages`, …), so they
could not rebuild the database from scratch.

We now keep a **baseline migration** in `supabase/migrations/` that is a full
dump of the live schema. Going forward:

- New schema changes → a new timestamped file in `supabase/migrations/`
  (`supabase migration new <name>`), not ad-hoc edits in the dashboard.
- The legacy scripts are archived in `supabase/legacy-sql/` for reference only.
  They are already represented in the baseline; don't re-run them against a DB
  that has the baseline applied.

## One-time baseline setup

Run these from the project root. The dump connects directly to Postgres, so it
will prompt for the **database password** (Dashboard → Project Settings →
Database → Database password; reset it there if unknown).

```sh
# 1. Dump the full live schema into the baseline migration
supabase db dump --linked -f supabase/migrations/00000000000000_baseline.sql

# 2. Tell Supabase the live DB already has this baseline, so a future
#    `supabase db push` won't try to replay it
supabase migration repair --status applied 00000000000000

# 3. Confirm local and remote migration history agree
supabase migration list
```

If the CLI says "Access token not provided", set it first (Windows, token from
Credential Manager target `Supabase CLI:supabase`, or from
https://supabase.com/dashboard/account/tokens):

```powershell
$env:SUPABASE_ACCESS_TOKEN = "sbp_..."
```

## Day-to-day

```sh
supabase migration new add_something      # create a new migration file
# ...edit the generated SQL...
npm run check:assistant-access            # run from repository root, requires Docker
supabase db push                          # apply pending migrations to the linked DB
```

## Mandatory assistant access check

Run `npm run check:assistant-access` before applying database changes. GitHub
requires **Assistant access** on main. A manual Supabase CLI push or SQL editor
session runs outside GitHub and does not enforce repository rules.

The check replays migrations in a disposable PostgreSQL 17 container with
networking disabled. It uses stand-ins for Auth, Storage, Vault, cron and HTTP.
It never needs a linked project, member data or API keys. The historical
migrations through 20270101090000 are pinned. Add migrations after that
baseline instead of changing its digest to resolve an error.

The default for new tables is private. For server-only objects revoke access
from PUBLIC, anon and authenticated. For member tables enable RLS, grant only
the necessary operations, and add a restrictive policy alongside the usual
permissive ownership policy. The following example covers all four operations.

```sql
alter table public.example enable row level security;
revoke all on public.example from public, anon, authenticated;
grant select on public.example to authenticated;
create policy owner_read on public.example for select to authenticated
 using (owner_id = (select auth.uid()));
create policy deny_assistants on public.example as restrictive for all to public
 using (not public.is_assistant_token())
 with check (not public.is_assistant_token());
```

For new or replaced member-callable functions use
`perform public.refuse_assistant_token();` as the first statement after
`begin`. Use simple declarations before it. Move initialisation and exception
handling into subsequent code. Revoke execution from PUBLIC, anon and
authenticated for server-only functions, including each overload.

The gate checks effective grants, parsed policies and stored function
definitions. It also protects existing private property tables. It is
conservative about views, SQL functions and nonstandard guards. A genuinely
assistant-readable exception needs a narrow, reviewed rule and regression
test. Do not exempt an object by name alone. Review the schema changes as
well as the tests. An unchanged legacy object passing this comparison is
not a security audit of its behaviour.
