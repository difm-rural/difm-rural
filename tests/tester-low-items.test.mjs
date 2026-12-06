// Tester feedback, low items 13–25: Q&A and photos, offer edits, referrals,
// posting, confirming, job page, wording, navigation, cards and the booking sent
// confirmation.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {defaultArrivalTime} from '../shared/arrivalTime.ts'
import {jobNextMove} from '../shared/nextMove.ts'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('15: offer edits are stamped and the requester is told, in the database',()=>{
 const sql=read('supabase/migrations/20261209090000_offer_edits.sql')
 assert.match(sql,/add column if not exists edited_at timestamptz/)
 assert.match(sql,/old\.status = 'pending' and new\.status = 'pending' and public\.bid_terms_changed\(old, new\)/)
 assert.match(sql,/new\.edited_at := old\.edited_at;/)
 assert.match(sql,/'bid_updated'/)
 assert.match(read('provider-web/src/app/jobs/[id]/page.tsx'),/Edited \{nzDate\(new Date\(b\.edited_at\)\)\}/)
})

test('16: referrals use full names and carry the note',()=>{
 const sql=read('supabase/migrations/20261209100000_referral_names.sql')
 assert.match(sql,/function public\.referral_member_name/)
 assert.doesNotMatch(sql,/referral_first_name\(/)
 assert.match(sql,/v_note text := coalesce/)
})

test('16: uninvited recommendations put an open job on the requester\'s list',()=>{
 const job={status:'open',requester_id:'r'}
 const move=jobNextMove(job,'requester',{recommendationCount:2})
 assert.equal(move.needsAction,true)
 assert.equal(move.actionLabel,'View recommendations')
})

test('18: last location prefills a new job; trough jobs file under Water & Drainage',()=>{
 assert.match(read('provider-web/src/app/jobs/new/page.tsx'),/if\(!seed&&!propertyOrigin\)/)
 assert.match(read('provider-web/src/app/jobs/new/job-form.tsx'),/Filled in from your last job\./)
 for(const path of ['provider-web/src/app/jobs/new/job-form.tsx','provider-web/src/app/work-actions.ts','src/lib/categorize.js'])
  assert.match(read(path),/\/\\btroughs\?\\b\/i\.test\([^)]*\)\)?[^\n]*Water & Drainage/)
})

test('19: a known arrival day gets a sensible default time',()=>{
 const now=new Date('2026-12-05T01:30:00Z')   // 2:30 pm in Auckland (NZDT)
 assert.equal(defaultArrivalTime('2026-12-07',now),'09:00')
 assert.equal(defaultArrivalTime('2026-12-05',now),'15:00')
 assert.equal(defaultArrivalTime('2026-12-04',now),'')
 assert.equal(defaultArrivalTime('',now),'')
 assert.equal(defaultArrivalTime('2026-12-05',new Date('2026-12-05T08:30:00Z')),'')  // 9:30 pm
 assert.equal(defaultArrivalTime('2026-12-05',new Date('2026-12-04T18:00:00Z')),'09:00')  // 7 am
})

test('19: payment method is not preselected; Confirm says what it is waiting for',()=>{
 const web=read('provider-web/src/app/jobs/[id]/confirm-job.tsx')
 assert.match(web,/const \[choice,setChoice\]=useState\(''\)/)
 assert.match(web,/name="method" value=\{choice\|\|'agreed'\}/)
 assert.match(web,/Choose an arrival time to confirm\./)
 const app=read('src/components/ConfirmJobSheet.js')
 assert.match(app,/const \[choice, setChoice\] = useState\(''\)/)
 assert.match(app,/p_method: choice \|\| 'agreed'/)
 assert.doesNotMatch(app,/\{choice \? \(\s*<View style=\{styles\.previewBox\}>/)
})

test('20: the review form names the job',()=>{
 assert.match(read('provider-web/src/app/jobs/[id]/page.tsx'),/forTitle=\{job\.title\}\/>/)
 assert.equal((read('src/screens/JobDetailScreen.js').match(/forTitle=\{job\?\.title\}/g)||[]).length,2)
 assert.match(read('src/screens/ManageTaskScreen.js'),/forTitle=\{job\?\.title\}/)
})

test('22: other people\'s listings never light up My listings',()=>{
 // There is no separate My listings item any more: every /listings page belongs to Listings.
 const shell=read('provider-web/src/components/app-shell.tsx')
 assert.match(shell,/const navPath=displayPath\.startsWith\('\/listings'\)\?'\/browse':displayPath/)
 assert.doesNotMatch(shell,/label: 'My listings'/)
})

test('24–25: card wording and a booking sent confirmation that stays',()=>{
 assert.match(read('provider-web/src/app/jobs/page.tsx'),/'No area given'/)
 const notice=read('provider-web/src/components/work/booking-sent-notice.tsx')
 assert.match(notice,/Nothing is booked or paid yet\./)
 assert.match(notice,/Got it/)
 assert.match(read('provider-web/src/app/bookings/[id]/page.tsx'),/<BookingSentNotice id=\{id\} justSent=\{sent==='1'\}/)
})
