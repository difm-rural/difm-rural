import type {PriceState} from '@shared/workPayment'
import {formatMoney} from '@shared/formatting'
import {ActionForm} from '@/components/action-form'
import {setBookingAgreedPrice} from '@/app/bookings/agreed-price-actions'
import {agreedPriceLine, canReviewTotal, hasAgreedPrice, materialsLabel, type AgreedPriceBooking} from '@shared/agreedPrice'

export function AgreedPriceSection({booking,bookingId,bidId,terms,role,setByName,otherFirst}:{booking:AgreedPriceBooking;bookingId:string;bidId?:string;terms?:PriceState|null;role:'provider'|'requester';setByName?:string|null;otherFirst:string}){
 const pending=!terms?.paid && (bidId || canReviewTotal(booking,role)) ? terms?.pending : null
 const agreed=!bidId && hasAgreedPrice(booking)
 if(!pending && !agreed)return null
 const fields=<><input type="hidden" name="subject" value={bookingId}/><input type="hidden" name="bid" value={bidId||''}/>
  </>
 return <section className="card work-detail" id="agreed-price">
  {agreed&&<><p><strong>{agreedPriceLine(booking,setByName)}</strong></p>
   {materialsLabel(booking.agreed_price_materials_included)&&<p>{materialsLabel(booking.agreed_price_materials_included)}</p>}
   {booking.agreed_price_note&&<p className="work-description">{booking.agreed_price_note}</p>}</>}
  {pending&&<><p><strong>Confirm total · {formatMoney(pending.amount)}</strong></p>
    {pending.note&&<p>{pending.note}</p>}<p>{materialsLabel(pending.materials)}</p>
    {pending.mine&&<p>Waiting for {otherFirst} to agree.</p>}
    {(pending.mine?['withdraw']:['accept','decline']).map(action=>
      <ActionForm key={action} action={setBookingAgreedPrice} label={action==='accept'?'Agree to '+formatMoney(pending.amount):action==='decline'?'Decline proposal':'Withdraw proposal'}>
       {fields}<input type="hidden" name="decision" value={action}/><input type="hidden" name="change" value={pending.id}/>
      </ActionForm>)}
   </>}
 </section>
}
