import {ActionForm} from '@/components/action-form'
import {setBookingAgreedPrice} from '@/app/bookings/agreed-price-actions'
import {AGREED_PRICE_NOTE_MAX, agreedPriceLine, canSetAgreedPrice, hasAgreedPrice, materialsLabel, type AgreedPriceBooking} from '@shared/agreedPrice'

// The agreed price on a confirmed booking (20261226090000). Either person can
// set or change it; each change is recorded, posted in the chat and sent to the
// other person. The estimate stays in the summary as the "Original estimate".
export function AgreedPriceSection({booking,bookingId,role,setByName,otherFirst}:{booking:AgreedPriceBooking;bookingId:string;role:'provider'|'requester';setByName?:string|null;otherFirst:string}){
 const agreed=hasAgreedPrice(booking),canSet=canSetAgreedPrice(booking,role)
 if(!agreed&&!canSet)return null
 const materials=booking.agreed_price_materials_included===true?'included':booking.agreed_price_materials_included===false?'extra':''
 return <section className="card work-detail" id="agreed-price"><h2>Agreed price</h2>
  {agreed?<><p><strong>{agreedPriceLine(booking,setByName)}</strong></p>
   {materialsLabel(booking.agreed_price_materials_included)&&<p>{materialsLabel(booking.agreed_price_materials_included)}</p>}
   {booking.agreed_price_note&&<p className="work-description">{booking.agreed_price_note}</p>}</>
  :<p>Once you&apos;ve agreed a price with {otherFirst}, record it here. Payment is still sorted between you.</p>}
  {canSet&&<details className="activity-action"><summary>{agreed?'Change agreed price':'Set agreed price'}</summary>
   <ActionForm action={setBookingAgreedPrice} label="Save agreed price" closeOnSuccess>
    <input type="hidden" name="booking_id" value={bookingId}/>
    <label className="lform-field">Amount (NZD) *<input name="amount" inputMode="decimal" required defaultValue={agreed?String(Number(booking.agreed_price)):''} placeholder="e.g. 450"/></label>
    <fieldset className="lform-field"><legend>Materials</legend>
     {[['included','Included'],['extra','Extra'],['','Not said']].map(([value,label])=><label key={label} className="activity-confirm"><input type="radio" name="materials" value={value} defaultChecked={materials===value}/> {label}</label>)}
    </fieldset>
    <label className="lform-field">What&apos;s included (optional)<textarea name="note" rows={3} maxLength={AGREED_PRICE_NOTE_MAX} defaultValue={booking.agreed_price_note||''} placeholder="e.g. 120 m of 7-wire, two days"/></label>
    <p className="muted">{otherFirst} is told{agreed?', and the change is kept in the booking history':''}.</p>
   </ActionForm>
  </details>}
 </section>
}
