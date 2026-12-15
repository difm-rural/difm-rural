-- Disposable PostgreSQL 17 only. No Supabase credentials, HTTP requests or scheduled jobs.
create role anon;
create role authenticated;
create role service_role bypassrls;
create role supabase_admin superuser;
create role authenticator;
create role dashboard_user;
create schema auth;
create table auth.users(id uuid primary key, email text, created_at timestamptz, last_sign_in_at timestamptz,
 raw_user_meta_data jsonb, raw_app_meta_data jsonb, phone text, encrypted_password text);
create table auth.sessions(id uuid primary key, user_id uuid, oauth_client_id uuid,created_at timestamptz,updated_at timestamptz,not_after timestamptz);
create function auth.jwt() returns jsonb stable language sql as $$
 select nullif(current_setting('request.jwt.claims',true),'')::jsonb
$$;
create function auth.uid() returns uuid stable language sql as $$
 select coalesce(auth.jwt()->>'sub',nullif(current_setting('request.jwt.claim.sub',true),''))::uuid
$$;
create function auth.role() returns text stable language sql as $$select auth.jwt()->>'role'$$;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,owner uuid,
 owner_id text,metadata jsonb,created_at timestamptz,updated_at timestamptz);
alter table storage.objects enable row level security;
create function storage.foldername(text) returns text[] language sql as $$select string_to_array($1,'/')$$;
grant usage on schema auth,storage to anon,authenticated,service_role;
grant all on storage.objects to anon,authenticated,service_role;
create schema extensions;
create schema vault;
create table vault.decrypted_secrets(name text,decrypted_secret text);
create schema net;
create function net.http_post(url text,body jsonb default '{}',params jsonb default '{}',headers jsonb default '{}',timeout_milliseconds integer default 0)
 returns bigint language sql as $$select 1::bigint$$;
create schema cron;
create table cron.job(jobid bigserial,jobname text,schedule text,command text,active boolean default true);
create function cron.schedule(text,text,text) returns bigint language sql as $$
 insert into cron.job(jobname,schedule,command) values($1,$2,$3) returning jobid
$$;
create function cron.unschedule(bigint) returns boolean language sql as $$delete from cron.job where jobid=$1 returning true$$;
create publication supabase_realtime;
-- The baseline creates the public schema itself.
drop schema public;
