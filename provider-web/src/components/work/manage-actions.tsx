import { ActionForm } from '@/components/action-form'
import { manageArrangement } from '@/app/activity/actions'
import type { WorkAction } from '@/lib/activity-policy'
import { arrivalStillAhead } from '@/lib/work'
import { formatWorkDateTime } from '@shared/formatting'
import { WorkDateField } from './work-date-field'

// The management actions for a job or booking. Shared by the job workspace
// (/jobs/[id]#manage) and the booking manage page. For Mark complete the button
// is the confirmation — no required tick. Jobs have flexible payment: it is
// either already marked as taken care of, or an optional, never pre-ticked box.
// Cancel, withdraw, cancellation and close-arrangement actions keep their
// required confirm tick.
const CANCEL_REASONS=['No longer needed','Found someone else','Budget has changed','Posted by mistake','Provider not responding','Other']
// Jobs also: already done another way, or a test post (tester feedback).
const CANCEL_JOB_REASONS=['No longer needed','Already done another way','Just testing','Found someone else','Budget has changed','Posted by mistake','Provider not responding','Other']
// The confirm tick reads "I want to cancel this job", not "I want to cancel job".
const CONFIRM_TEXT:Partial<Record<WorkAction,string>>={cancel:'cancel this job',withdraw:'withdraw this request',withdraw_job:'withdraw from this job',request_cancel:'request cancellation',confirm_cancel:'confirm the cancellation'}
const PENDING:Partial<Record<WorkAction,string>>={complete:'Marking complete…',cancel:'Cancelling…',withdraw:'Withdrawing…',withdraw_job:'Withdrawing…',request_cancel:'Sending request…',confirm_cancel:'Confirming…'}
export const WITHDRAW_JOB_REASONS=['I can no longer do it','The timing no longer works','The job is different from what was described','Other']
const ACTIONS: Record<Exclude<WorkAction,'review'>,{label:string;detail:string}>={
  complete:{label:'Mark complete',detail:'Mark this work complete when it has finished. Both people can then leave a review.'},
  cancel:{label:'Cancel job',detail:'This closes the job. If an offer has been accepted, the provider will be notified.'},
  withdraw_job:{label:'Withdraw from this job',detail:'Your offer is removed and the job opens for offers again. The requester sees your reason.'},
  withdraw:{label:'Withdraw request',detail:'This request has not been accepted. You can withdraw it now; the provider will be notified.'},
  request_cancel:{label:'Request cancellation',detail:'The provider needs to confirm cancellation. The arrangement remains active until they do.'},
  confirm_cancel:{label:'Confirm cancellation',detail:'The requester has asked to cancel. Confirming ends this arrangement.'},
  close_grazing:{label:'Complete & Close',detail:'Finish the selected booking and close this grazing to new requests. Other bookings stay unchanged.'},
  relist_grazing:{label:'Complete & Relist',detail:'Finish the selected booking and make the grazing available for new booking requests. Other bookings stay unchanged.'},
  relist:{label:'Relist grazing',detail:'Make this grazing available again. The completed arrangement and its reviews remain in History.'},
}

export function ManageActions({kind,id,actions,otherFirst,embedded=false,arrivalStart=null,paidUpfront=false,workDate=null}:{kind:'job'|'booking';id:string;actions:WorkAction[];otherFirst:string;embedded?:boolean;arrivalStart?:string|null;paidUpfront?:boolean;workDate?:string|null}){
  // Completing before the agreed arrival time is allowed (plans change) but needs an extra tick.
  // A server component: rendered once per request, so it reads the request time (in the helper).
  const early=arrivalStillAhead(arrivalStart)
  const list=actions.filter((a):a is Exclude<WorkAction,'review'>=>a!=='review')
  if(!list.length)return null
  const Heading=embedded?'h3':'h2'
  return <section className={embedded?undefined:'card'} id="manage"><Heading>{kind==='job'?'Manage this job':'Manage this booking'}</Heading><p className="muted">Choose an action to see what will happen before confirming.</p>
    {list.map(intent=><details className="activity-action" key={intent} open={intent==='complete'&&(kind==='booking'||!early)||undefined}><summary>{ACTIONS[intent].label}</summary>
      <ActionForm action={manageArrangement} label={ACTIONS[intent].label} pendingLabel={PENDING[intent] || 'Saving…'}>
        <input type="hidden" name="id" value={id}/><input type="hidden" name="kind" value={kind}/><input type="hidden" name="intent" value={intent}/>
        <p>{intent==='complete'&&kind==='job'
          ? `Marking complete closes this job and invites ${otherFirst} to leave a review.`
          : intent==='complete'
          ? `Marking complete closes this booking and invites ${otherFirst} to leave a review. ${paidUpfront?'This booking was paid in advance.':'Sort payment with them as agreed — cash, bank transfer or invoice.'}`
          : (intent==='close_grazing'||intent==='relist_grazing')
          ? `Complete grazing arrangement? Confirm that the grazing arrangement has finished. Payment is arranged directly between requester and provider. Completing the booking does not collect or record payment. ${ACTIONS[intent].detail}`
          : ACTIONS[intent].detail}</p>
        {intent==='complete'&&kind==='job'&&<>
          <label className="lform-field">Completion note (optional)<textarea name="completion_note" rows={3} maxLength={1000} placeholder="What you fixed, materials used or follow-up needed"/><small>Shared with the customer.</small></label>
          <label className="lform-field">Final total (NZD, optional)<input name="final_total" type="number" min="0" max="99999999.99" step="0.01" inputMode="decimal"/><small>Leave blank to keep the original terms. Enter the full amount, not the difference.</small></label>
          <label className="activity-confirm"><input type="checkbox" name="agreed_total"/> If entered, I have agreed this total with the customer.</label>
        </>}
        {intent==='withdraw_job' && <><label className="lform-field">Reason *<select name="reason" required defaultValue=""><option value="" disabled>Choose a reason</option>{WITHDRAW_JOB_REASONS.map(r=><option key={r}>{r}</option>)}</select></label><label className="lform-field">Additional details (optional)<textarea name="note" rows={3} maxLength={300}/></label></>}
        {['cancel','withdraw','request_cancel'].includes(intent) && <><label className="lform-field">Reason *<select name="reason" required defaultValue=""><option value="" disabled>Choose a reason</option>{(kind==='job'&&intent==='cancel'?CANCEL_JOB_REASONS:CANCEL_REASONS).map(r=><option key={r}>{r}</option>)}</select></label><label className="lform-field">Additional details (optional)<textarea name="note" rows={3}/></label></>}
        {intent==='complete'&&kind==='booking'&&workDate&&<WorkDateField initial={workDate} earlyNote={early?`Heads up: this was booked for ${formatWorkDateTime(arrivalStart)}, which hasn't come yet. Only mark it complete if the work is already done.`:null}/>}
        {intent==='complete'&&early&&!(kind==='booking'&&workDate)&&<><p className="home-load-error" role="note">Heads up: this was booked for {formatWorkDateTime(arrivalStart)}, which hasn&apos;t come yet. Only mark it complete if the work is already done.</p><label className="activity-confirm"><input type="checkbox" required/> Yes, the work is already done.</label></>}
        {intent!=='complete'&&<label className="activity-confirm"><input type="checkbox" required/> {(intent==='close_grazing'||intent==='relist_grazing')?'I confirm the selected grazing arrangement has finished.':`I want to ${CONFIRM_TEXT[intent] || ACTIONS[intent].label.toLowerCase()}.`}</label>}
        {['close_grazing','relist_grazing'].includes(intent)&&<button type="reset" className="lform-cancel">Cancel</button>}
      </ActionForm>
    </details>)}
  </section>
}
