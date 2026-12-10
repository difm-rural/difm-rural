'use server'
import {revalidatePath} from 'next/cache'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'
import type {ActionState} from '@/components/action-form'
import {AGREED_PRICE_NOTE_MAX, parseAgreedAmount} from '@shared/agreedPrice'

// Either person on a confirmed booking: set or change the agreed price. The
// RPC (set_booking_agreed_price) checks who and when, records the history,
// posts the chat line and tells the other person.
export async function setBookingAgreedPrice(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider()
 const bookingId=String(data.get('booking_id')||''),amount=parseAgreedAmount(data.get('amount'))
 const note=String(data.get('note')||'').trim().slice(0,AGREED_PRICE_NOTE_MAX),materials=String(data.get('materials')||'')
 if(!validId(bookingId))return {error:'This booking is unavailable. Refresh and try again.'}
 if(amount===null)return {error:'Enter the agreed price in dollars, e.g. 450.'}
 const {error}=await supabase.rpc('set_booking_agreed_price',{p_booking:bookingId,p_amount:amount,p_note:note||null,p_materials_included:materials==='included'?true:materials==='extra'?false:null})
 if(error)return {error:"Couldn't save the agreed price. Refresh and try again."}
 revalidatePath('/bookings/'+bookingId);revalidatePath('/activity')
 return {error:'',success:'Agreed price saved. The other person has been told.'}
}
