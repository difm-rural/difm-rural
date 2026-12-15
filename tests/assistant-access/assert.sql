set search_path=public,pg_catalog;
do $$
declare problems text;
begin
 select string_agg(problem,E'\n' order by problem) into problems from pg_temp.assistant_gaps;
 if problems is not null then raise exception 'Assistant access check failed:%',E'\n'||problems; end if;
end $$;
