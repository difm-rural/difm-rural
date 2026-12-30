import type {PriceState} from '@shared/workPayment'
import {formatMoney} from '@shared/formatting'
import {ActionForm} from '@/components/action-form'
import {setBookingAgreedPrice} from '@/app/bookings/agreed-price-actions'
import {AGREED_PRICE_NOTE_MAX, agreedPriceLine, canSetAgreedPrice, hasAgreedPrice, materialsLabel, type AgreedPriceBooking} from '@shared/agreedPrice'

export function AgreedPriceSection({booking,bookingId,bidId,terms,role,setByName,otherFirst}:{booking:AgreedPriceBooking;bookingId:string;bidId?:string;terms?:PriceState|null;role:'provider'|'requester';setByName?:string|null;otherFirst:string}){
 const pending=terms?.pending
 const fields=<><input type="hidden" name="subject" value={bookingId}/><input type="hidden" name="bid" value={bidId||''}/>
  <input type="hidden" name="expected" value={terms?.total??''}/></>
 const agreed=hasAgreedPrice(booking),canSet=!terms?.paid&&canSetAgreedPrice(booking,role)
 if(!agreed&&!canSet)return null
 if(terms===null)return <p role="alert">Could not check the agreed price. Refresh to try again.</p>
 const materials=booking.agreed_price_materials_included===true?'included':booking.agreed_price_materials_included===false?'extra':''
 return <section className="card work-detail" id="agreed-price"><h2>Agreed price</h2>
  {agreed?<><p><strong>{agreedPriceLine(booking,setByName)}</strong></p>
   {materialsLabel(booking.agreed_price_materials_included)&&<p>{materialsLabel(booking.agreed_price_materials_included)}</p>}
   {booking.agreed_price_note&&<p className="work-description">{booking.agreed_price_note}</p>}</>
  :<p>Propose a total for {otherFirst} to approve. You pay each other directly.</p>}
  {pending&&<><p><strong>Proposed total · {formatMoney(pending.amount)}</strong></p>
    {pending.note&&<p>{pending.note}</p>}<p>{materialsLabel(pending.materials)}</p>
    {pending.mine&&<p>Waiting for {otherFirst} to agree.</p>}
    {(pending.mine?['withdraw']:['accept','decline']).map(action=>
      <ActionForm key={action} action={setBookingAgreedPrice} label={action==='accept'?'Agree to '+formatMoney(pending.amount):action==='decline'?'Decline proposal':'Withdraw proposal'}>
       {fields}<input type="hidden" name="decision" value={action}/><input type="hidden" name="change" value={pending.id}/>
      </ActionForm>)}
   </>}
  {canSet&&!pending&&<details className="activity-action"><summary>{agreed?'Change agreed price':'Set agreed price'}</summary>
   <ActionForm action={setBookingAgreedPrice} label="Send for approval" closeOnSuccess>
    {fields}
    <label className="lform-field">Proposed total (NZD) *<input name="amount" inputMode="decimal" required defaultValue={agreed?String(Number(booking.agreed_price)):''} placeholder="e.g. 450"/></label>
    <fieldset className="lform-field"><legend>Materials</legend>
     {[['included','Included'],['extra','Extra'],['','Not said']].map(([value,label])=><label key={label} className="activity-confirm"><input type="radio" name="materials" value={value} defaultChecked={materials===value}/> {label}</label>)}
    </fieldset>
    <label className="lform-field">What&apos;s included (optional)<textarea name="note" rows={3} maxLength={AGREED_PRICE_NOTE_MAX} defaultValue={booking.agreed_price_note||''} placeholder="e.g. 120 m of 7-wire, two days"/></label>
    <p className="muted">The proposed total takes effect when {otherFirst} approves.</p>
   </ActionForm>
  </details>}
 </section>
}
