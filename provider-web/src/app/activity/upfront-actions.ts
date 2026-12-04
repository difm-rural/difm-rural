'use server'
import {revalidatePath} from 'next/cache'
import {redirect} from 'next/navigation'
import {requireProvider} from '@/lib/auth'
import {validId} from '@/lib/job-input'
import type {ActionState} from '@/components/action-form'
import {DELIVERY_WINDOWS,PAYMENT_METHODS,paymentDetailsText,paymentFormError,type PaymentMethod} from '@shared/bookingPayment'

// Paid-in-advance bookings (shared/bookingPayment.ts). Each step is one RPC that
// checks who may do it and when; these only validate the form and refresh pages.
function refreshed(id:string){revalidatePath('/bookings/'+id);revalidatePath('/activity');revalidatePath('/')}
const text=(d:FormData,k:string)=>String(d.get(k)||'')

export async function sendBookingPaymentDetails(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'booking_id'),method=text(data,'method') as PaymentMethod
 if(!validId(id)||!PAYMENT_METHODS.some(m=>m.id===method))return {error:'Refresh the booking and try again.'}
 const form={method,accountName:text(data,'account_name'),accountNumber:text(data,'account_number'),reference:text(data,'reference'),note:text(data,'note')}
 const problem=paymentFormError(form);if(problem)return {error:problem}
 const {error}=await supabase.rpc('send_booking_payment_details',{p_booking:id,p_method:method,p_details:paymentDetailsText(form)})
 if(error)return {error:error.message||'Could not send your payment details. Refresh and try again.'}
 refreshed(id)
 redirect('/bookings/'+id+'?step=details')
}

export async function markBookingPaid(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'booking_id')
 if(!validId(id))return {error:'Refresh the booking and try again.'}
 const {error}=await supabase.rpc('mark_booking_paid',{p_booking:id})
 if(error)return {error:error.message||'Could not update. Refresh and try again.'}
 refreshed(id)
 redirect('/bookings/'+id+'?step=paid')
}

// Take back "I've paid" (unmark_booking_paid adds the chat line).
export async function unmarkBookingPaid(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'booking_id')
 if(!validId(id))return {error:'Refresh the booking and try again.'}
 const {error}=await supabase.rpc('unmark_booking_paid',{p_booking:id})
 if(error)return {error:error.message||'Could not update. Refresh and try again.'}
 refreshed(id)
 redirect('/bookings/'+id+'?step=unpaid')
}

export async function confirmUpfrontBooking(_:ActionState,data:FormData):Promise<ActionState>{
 const {supabase}=await requireProvider(),id=text(data,'booking_id'),date=text(data,'date'),window=text(data,'window')
 if(!validId(id))return {error:'Refresh the booking and try again.'}
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return {error:'Enter the date as dd/mm/yyyy, from today on.'}
 if(!DELIVERY_WINDOWS.some(w=>w.id===window))return {error:'Choose morning, lunch or afternoon.'}
 const {error}=await supabase.rpc('confirm_upfront_booking',{p_booking:id,p_date:date,p_window:window})
 if(error)return {error:error.message||'Could not confirm. Refresh and try again.'}
 refreshed(id)
 redirect('/bookings/'+id+'?step=confirmed')
}
