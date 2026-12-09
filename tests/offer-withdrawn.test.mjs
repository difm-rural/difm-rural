import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {notificationHint} from '../shared/notificationHints.ts'
import {NOTIFICATION_ICON_KEYS} from '../shared/notificationIcons.ts'
import {sideTag} from '../shared/marketSide.ts'

// A withdrawn offer used to vanish silently; the requester now gets a
// bid_withdrawn notice (which also refreshes their job page live).
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8').replace(/\r\n/g,'\n')
const sql=read('supabase/migrations/20261220090000_offer_withdrawn_notice.sql')
const fn=sql.slice(sql.indexOf('FUNCTION public.change_pending_job_offer'),sql.indexOf('FUNCTION public.enqueue_notification_email'))

test('bid_withdrawn: hint, icon and label match the other offer notices',()=>{
 assert.equal(notificationHint('bid_withdrawn'),'View job')
 assert.equal(NOTIFICATION_ICON_KEYS.bid_withdrawn,'alert')
 assert.equal(sideTag(null,{type:'bid_withdrawn'}),'OFFER')
})
test('withdrawing inserts the requester notice after the delete, with job_id metadata',()=>{
 const del=fn.indexOf("delete from public.bids where id=offer.id;"),ins=fn.indexOf('insert into public.notifications')
 assert.ok(del>0&&ins>del,'notice follows the delete')
 assert.match(fn,/values \(job\.requester_id, 'bid_withdrawn',/)
 assert.match(fn,/format\('%s withdrew their offer on "%s"', coalesce\(public\.profile_display_name\(offer\.provider_id\), 'A provider'\), coalesce\(job\.title, 'your job'\)\)/)
 assert.match(fn,/jsonb_build_object\('job_id', job\.id\)\);/)
 assert.match(fn,/if job\.requester_id is distinct from offer\.provider_id then/)
 assert.match(fn,/exception when others then\n\s+-- Never block the withdrawal[^\n]*\n\s+perform public\.log_trigger_error\('change_pending_job_offer', sqlstate, sqlerrm, offer\.id\);/,'a failed notice never blocks the withdrawal')
})
test('bid_withdrawn emails like new_bid, and push and email have titles',()=>{
 assert.match(sql,/'new_bid', 'bid_withdrawn', 'new_booking',/)
 assert.match(read('supabase/functions/send-push/index.ts'),/bid_withdrawn: +'Offer withdrawn',/)
 assert.doesNotMatch(read('supabase/functions/send-push/index.ts'),/IN_APP_ONLY = new Set\([^)]*bid_withdrawn/)
 assert.match(read('supabase/functions/process-email-outbox/index.ts'),/bid_withdrawn: +'An offer was withdrawn',/)
})
