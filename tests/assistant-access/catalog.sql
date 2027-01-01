-- Snapshot the application's pre-gate schema, then inspect the catalog after
-- replay. Include overloads and effective grants (including inherited PUBLIC).
-- Never grant a permanent exemption just because an object name is familiar.
create temporary view checked_tables as
select c.oid, n.nspname, c.relname, c.relrowsecurity,
 has_schema_privilege('authenticated',n.oid,'usage') and (
  has_any_column_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
  or has_table_privilege('authenticated',c.oid,'DELETE,TRUNCATE,TRIGGER')
 ) as reachable,
 has_table_privilege('authenticated',c.oid,'TRUNCATE') as truncatable,
 coalesce((select string_agg(p.oid::text || ':' || p.polname || ':' || p.polcmd::text || ':' ||
   p.polpermissive::text || ':' || p.polroles::text || ':' || coalesce(p.polqual::text,'') || ':' ||
   coalesce(p.polwithcheck::text,''),',' order by p.oid)
   from pg_policy p where p.polrelid=c.oid),'') as policies,
 c.relacl::text as grants
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_'
 and c.relkind in ('r','p','f','v','m');

create temporary view checked_functions as
select p.oid, n.nspname,p.proname,p.oid::regprocedure::text as signature,
 p.prosrc, l.lanname,p.prosecdef,p.proconfig,p.provolatile,p.prokind,
 pg_get_functiondef(p.oid) as definition,
 has_schema_privilege('authenticated',n.oid,'usage') and
 has_function_privilege('authenticated',p.oid,'execute') as reachable
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
join pg_language l on l.oid=p.prolang
where n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_'
 and p.prokind in ('f','p','w');

create temporary table prior_tables as select * from checked_tables;
create temporary table prior_functions as select * from checked_functions;

-- Compare parsed policy expressions with the canonical guard. Policy names
-- and comments cannot satisfy this check. Both halves of UPDATE must be safe.
-- The map predates the helper. Compare its equivalent, parsed JWT expression.
create temporary table guard_reference(id int);
create policy legacy_map on guard_reference using ((select auth.jwt()->>'client_id') is null);
create temporary view guard_expressions as
 select '(NOT is_assistant_token())' as expression
 union all select pg_get_expr(polqual,polrelid) from pg_policy where polrelid='guard_reference'::regclass;
create temporary view assistant_gaps as
with protected as (
 select p.polrelid,op
 from pg_policy p cross join unnest(array['r','a','w','d']) op
 where not p.polpermissive and (0=any(p.polroles) or exists(select from pg_roles where rolname='authenticated' and oid=any(p.polroles)))
  and p.polcmd::text in ('*',op)
  and (op='a' or pg_get_expr(p.polqual,p.polrelid) in (select expression from guard_expressions))
  and (op not in ('a','w') or pg_get_expr(coalesce(p.polwithcheck,p.polqual),p.polrelid) in (select expression from guard_expressions))
), changed as (
 select t.* from checked_tables t left join prior_tables b using(oid)
 where t.reachable and (
   b.oid is null or not b.reachable or b.relrowsecurity<>t.relrowsecurity
   or (b.nspname,b.relname)<>(t.nspname,t.relname)
   or b.grants is distinct from t.grants
   or (b.policies<>t.policies and t.nspname<>'storage')
   or t.relname in ('maintenance_properties','property_maintenance','property_assets',
                    'private_property_maps','property_network_contacts','property_network_contact_links')
 )
)
select 'Table or view '||quote_ident(t.nspname)||'.'||quote_ident(t.relname)||
 ': revoke member access or enable RLS, deny TRUNCATE and add restrictive assistant policies for all four operations' as problem
from changed t where not t.relrowsecurity or t.truncatable or
 (select count(distinct op) from protected where polrelid=t.oid
    and not (op='r' and t.nspname='public' and t.relname in ('jobs','profiles','job_questions')))
  < case when t.nspname='public' and t.relname in ('jobs','profiles','job_questions') then 3 else 4 end
union all
select 'Function '||f.signature||': revoke member execution or call public.refuse_assistant_token() first'
from checked_functions f left join prior_functions b using(oid)
where f.reachable and (b.oid is null or not b.reachable or f.definition<>b.definition
 or f.proname in ('save_property_maintenance','save_property_asset'))
 and not (
  f.lanname='plpgsql' and f.prosrc ~* '^\s*(declare\s+([a-z_][a-z_0-9]*\s+[a-z_][a-z_0-9.]*(\s*:=\s*auth\.uid\(\))?\s*;\s*)+)?begin\s+perform\s+public\.refuse_assistant_token\(\)\s*;'
  and f.prosrc !~* '\mexception\s+when\M'
 )
 -- A reviewed, non-writing storage predicate returns false for an assistant.
 -- Pin the body, signature and execution context; any change needs review.
 and not (f.nspname='public' and f.signature='owns_work_file(text)' and f.lanname='sql'
  and not f.prosecdef and f.provolatile='s' and f.proconfig is not distinct from array['search_path=""']
  and encode(sha256(convert_to(f.prosrc,'UTF8')),'hex')='a206bd1ba73b113464f468b520d56d9b820947671da54eef45d7bead9afba856')
 -- Paused-job visibility is a read-only predicate. It returns false for an
 -- assistant on a paused or pause-cancelled job, and otherwise follows can_view_job.
 and not (f.nspname='public' and f.signature='can_view_listed_job(uuid)' and f.lanname='sql'
  and f.prosecdef and f.provolatile='s' and f.proconfig is not distinct from array['search_path=""']
  and encode(sha256(convert_to(f.prosrc,'UTF8')),'hex')='c003a05ec9705298ace2af3d6e5d549be80e2d487cb3107909144934059b7bf8')
union all
select 'Missing or modified token helper '||b.signature
from prior_functions b left join checked_functions f using(oid)
where b.nspname='public' and b.proname in ('is_assistant_token','refuse_assistant_token')
 and (f.definition is distinct from b.definition or not f.reachable);
