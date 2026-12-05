// Tester feedback, medium items 5–11: booking titles with the option, full
// names on reviews, the booking date, the standard rate, cancel/complete chat
// lines and reasons, and saving feedback.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chatEventText,isChatEvent} from '../shared/chatEvents.ts'
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8')

test('5: booking notices and app sheets name the booked option',()=>{
 const sql=read('supabase/migrations/20261208100000_booking_notice_titles.sql')
 assert.equal((sql.match(/public\.booking_display_title\(bk\.id\)/g)||[]).length,3)
 const screen=read('src/screens/ServiceBookingDetailScreen.js')
 assert.match(screen,/<BookingPaymentSheet[\s\S]{0,200}title=\{workTitle\}/)
 assert.match(screen,/<CancelModal[^\n]*subtitle=\{workTitle\}/)
})

test('6: reviews name people in full on jobs too',()=>{
 assert.match(read('provider-web/src/components/work/reviews-section.tsx'),/const firstName=displayName\(personName,'the other person'\)/)
 assert.doesNotMatch(read('src/screens/JobDetailScreen.js'),/fromLabel="(requester|provider)"/)
})

test('7: the web booking date has a minimum and defaults to tomorrow',()=>{
 const form=read('provider-web/src/app/browse/[id]/request/request-form.tsx')
 assert.match(form,/if\(e\.target\.value==='specific'&&!date\)setDate\(addDays\(nzToday\(\),1\)\)/)
 assert.match(form,/<DateInput name="date" type="date" required min=\{nzToday\(\)\}/)
})

test('8: rate options always show the standard rate',()=>{
 assert.match(read('provider-web/src/app/listings/listing-form.tsx'),/<dt>Rate options<\/dt><dd><p>\{STANDARD_RATE_LABEL\}:/)
 assert.match(read('src/screens/ServiceDetailScreen.js'),/label=\{variants\.length \? STANDARD_RATE_LABEL : 'Rate'\}/)
})

test('9 and 10: cancel and complete leave a chat line, shown as a status line with the reason',()=>{
 assert.equal(chatEventText('Cancelled this job. Reason: Just testing.\nSorry!',false,'Paul Croft'),'Paul Croft cancelled this job. Reason: Just testing.\nSorry!')
 assert.equal(chatEventText('Cancelled this job.',true),'You cancelled this job.')
 assert.equal(chatEventText('Job marked complete ✓',false,'Pat Provider'),'Pat Provider marked the job complete ✓')
 assert.equal(chatEventText('Asked to cancel this booking. Reason: Found someone else.',false,'Rita'),'Rita asked to cancel this booking. Reason: Found someone else.')
 assert.equal(isChatEvent('Cancelled the order'),false)
 const sql=read('supabase/migrations/20261208110000_status_chat_lines.sql')
 assert.match(sql,/'Cancelled this job\.' \|\| public\.status_chat_line_reason\(new\.cancellation_reason, new\.cancellation_note\)/)
 assert.match(sql,/values \(new\.id, v_provider, new\.requester_id, 'Job marked complete ✓'\)/)
 // No duplicate "New message" for these lines.
 assert.match(sql,/if new\.job_id is not null and public\.is_job_event_line\(new\.content\) then\s*return new;/)
 for(const prefix of ['Withdrew this booking request.','Asked to cancel this booking.','Declined this booking request.'])assert.ok(sql.includes(`like '${prefix}%'`),prefix)
 const actions=read('provider-web/src/components/work/manage-actions.tsx')
 assert.match(actions,/cancel:'cancel this job'/)
 assert.match(actions,/'Already done another way','Just testing'/)
 assert.match(read('src/components/CancelModal.js'),/'Already done another way',\s*'Just testing',/)
 assert.match(read('provider-web/src/app/jobs/[id]/page.tsx'),/job\.status==='cancelled'&&manageRole&&<section className="work-cancelled-banner"/)
 assert.match(read('src/screens/ManageTaskScreen.js'),/job\.status === 'cancelled' && <View style=\{styles\.cancelBox\}>/)
})

test('11: saves show a spinner and say what is happening; the category is chosen before Review',()=>{
 assert.match(read('provider-web/src/components/action-form.tsx'),/<LoaderCircle className="spin"/)
 assert.match(read('provider-web/src/components/work/manage-actions.tsx'),/complete:'Marking complete…'/)
 const form=read('provider-web/src/app/jobs/new/job-form.tsx')
 assert.match(form,/const detailsDone=step>2/)
 assert.match(form,/'Choosing a category…'/)
})
