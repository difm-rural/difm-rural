import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const sql=readFileSync(new URL('../supabase/migrations/20261217090000_trigger_error_log.sql',import.meta.url),'utf8').replace(/\r\n/g,'\n')

test('trigger_errors: admin read-only, written only by the definer logger',()=>{
 assert.match(sql,/create table if not exists public\.trigger_errors \(\s+id\s+bigint generated always as identity primary key,\s+function_name text not null,\s+error_code\s+text,\s+message\s+text,\s+row_id\s+uuid,\s+created_at\s+timestamptz not null default now\(\)/)
 assert.match(sql,/for select to authenticated using \(public\.current_user_is_admin\(\)\)/)
 assert.match(sql,/revoke all on public\.trigger_errors from public, anon, authenticated;\ngrant select on public\.trigger_errors to authenticated;/)
 assert.doesNotMatch(sql,/grant (insert|update|delete)[^;]*trigger_errors/)
 assert.match(sql,/function public\.log_trigger_error\([^)]*\)\nreturns void language plpgsql security definer set search_path = public/)
 assert.match(sql,/revoke all on function public\.log_trigger_error\(text, text, text, uuid\) from public, anon, authenticated/)
})

test('notification triggers log their error and still return new',()=>{
 for(const name of ['notify_new_message','notify_bid_placed','notify_bid_status_change']){
  const body=sql.slice(sql.indexOf(`create or replace function public.${name}()`))
  const handler=body.slice(body.indexOf('exception when others then'),body.indexOf('$$;'))
  assert.match(handler,new RegExp(String.raw`perform public\.log_trigger_error\('${name}', sqlstate, sqlerrm, new\.id\);\s+return new;\s+end;`),name)
 }
})
