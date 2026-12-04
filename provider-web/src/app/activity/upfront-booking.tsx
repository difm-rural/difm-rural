'use client'
import {useState} from 'react'
import {ActionForm} from '@/components/action-form'
import {DELIVERY_WINDOWS,PAYMENT_METHODS,initialDeliveryDay,paymentDetailsText,upfrontStatusText,type PaymentForm,type PaymentMethod,type UpfrontStage} from '@shared/bookingPayment'
import {NzDateField} from '@/components/nz-date-field'
import {nzToday} from '@shared/postingDates'
import {formatDate as nzDate} from '@shared/formatting'
import {confirmUpfrontBooking,markBookingPaid,sendBookingPaymentDetails,unmarkBookingPaid} from './upfront-actions'

// Paid-in-advance booking steps on the booking page (mirrors the app):
// provider sends payment details -> requester can say "I've paid" -> provider
// confirms with a date and morning / lunch / afternoon.
export function UpfrontBookingPanel({bookingId,stage,role,otherFirst,title,previous,requestedDate=null}:{
 bookingId:string;stage:UpfrontStage;role:'provider'|'requester';otherFirst:string;title:string;previous?:Partial<PaymentForm>;requestedDate?:string|null
}){
 const [method,setMethod]=useState<PaymentMethod>(previous?.method||'bank_transfer')
 const [form,setForm]=useState({accountName:previous?.accountName||'',accountNumber:previous?.accountNumber||'',reference:('Booking: '+title).slice(0,120),note:''})
 const set=(k:keyof typeof form)=>(e:{target:{value:string}})=>setForm(f=>({...f,[k]:e.target.value}))
 return <section className="card upfront-booking" aria-label="Paid in advance">
  <h2>Paid in advance</h2>
  <p>{upfrontStatusText(stage,role,otherFirst)}</p>

  {role==='provider'&&stage==='send_details'&&<ActionForm action={sendBookingPaymentDetails} label="Send to chat" pendingLabel="Sending…">
   <input type="hidden" name="booking_id" value={bookingId}/><input type="hidden" name="method" value={method}/>
   <fieldset className="upfront-methods"><legend>How would you like to be paid?</legend>
    {PAYMENT_METHODS.map(m=><label key={m.id} className={method===m.id?'selected':undefined}><input type="radio" name="method_choice" checked={method===m.id} onChange={()=>setMethod(m.id)}/>{m.label}</label>)}
   </fieldset>
   {method==='bank_transfer'&&<>
    <label className="lform-field">Account name<input name="account_name" value={form.accountName} onChange={set('accountName')} maxLength={120}/></label>
    <label className="lform-field">Account number<input name="account_number" value={form.accountNumber} onChange={set('accountNumber')} maxLength={40} placeholder="00-0000-0000000-00" required/></label>
    <label className="lform-field">Reference<input name="reference" value={form.reference} onChange={set('reference')} maxLength={120}/></label>
   </>}
   <label className="lform-field">{method==='other'?'How should they pay?':'Anything else? (optional)'}<textarea name="note" rows={2} value={form.note} onChange={set('note')} maxLength={500} required={method==='other'}/></label>
   <div className="upfront-preview"><strong>Message to {otherFirst}</strong><pre>{'Payment details for this booking:\n'+paymentDetailsText({method,...form})}</pre></div>
  </ActionForm>}

  {role==='provider'&&(stage==='awaiting_payment'||stage==='paid')&&<details className="activity-action" open={stage==='paid'||undefined}><summary>Confirm booking</summary>
   <ActionForm action={confirmUpfrontBooking} label="Confirm booking" pendingLabel="Confirming…">
    <input type="hidden" name="booking_id" value={bookingId}/>
    {stage!=='paid'&&<p className="muted">{otherFirst} hasn&apos;t said they&apos;ve paid yet. Confirm now only if you&apos;re happy to.</p>}
    <NzDateField name="date" label="Date" min={nzToday()} defaultValue={initialDeliveryDay(requestedDate,nzToday())} required/>
    <fieldset className="upfront-methods"><legend>Roughly when? (an estimate)</legend>
     {DELIVERY_WINDOWS.map(w=><label key={w.id}><input type="radio" name="window" value={w.id} required/>{w.label}</label>)}
    </fieldset>
   </ActionForm>
  </details>}

  {role==='requester'&&stage==='awaiting_payment'&&<ActionForm action={markBookingPaid} label="I've paid" pendingLabel="Sending…">
   <input type="hidden" name="booking_id" value={bookingId}/>
   <p className="muted">Pay {otherFirst} using the details in the chat, then let them know here. They&apos;ll confirm a date.</p>
   <label className="activity-confirm"><input type="checkbox" required/> I&apos;ve paid {otherFirst}.</label>
  </ActionForm>}

  {role==='requester'&&stage==='paid'&&<ActionForm action={unmarkBookingPaid} label="Undo I've paid" pendingLabel="Undoing…">
   <input type="hidden" name="booking_id" value={bookingId}/>
   <p className="muted">Tapped it by mistake? Undo it and {otherFirst} will see that in the chat.</p>
  </ActionForm>}
 </section>
}

// After the booking is confirmed the steps above are done, but how it was paid
// still matters (water test 3): keep a short "Paid in advance" record on the page.
export function PaidInAdvanceSummary({role,otherFirst,detailsSentAt,paidAt}:{role:'provider'|'requester';otherFirst:string;detailsSentAt:string;paidAt:string|null}){
 const day=(value:string)=>nzDate(new Date(value))
 return <section className="card upfront-booking" aria-label="Paid in advance">
  <h2>Paid in advance</h2>
  <p>{role==='provider'?'You sent payment details':otherFirst+' sent payment details'} on {day(detailsSentAt)}.</p>
  <p>{paidAt?(role==='requester'?'You said you paid':otherFirst+' said they paid')+' on '+day(paidAt)+'.':(role==='requester'?'You didn\'t mark it as paid here.':otherFirst+' didn\'t mark it as paid here.')}</p>
 </section>
}
