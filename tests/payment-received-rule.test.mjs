import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PAYMENT_RECEIVED_MARKERS,bookingPaymentAcknowledgementAvailable,canMarkPaymentReceived,paymentAcknowledgementAvailable} from '../shared/paymentAcknowledgement.ts'

test('one "who can mark payment received" rule for jobs and bookings: provider only, once complete',()=>{
 assert.deepEqual([...PAYMENT_RECEIVED_MARKERS],['provider'])
 assert.equal(canMarkPaymentReceived('provider','completed'),true)
 assert.equal(canMarkPaymentReceived('requester','completed'),false)
 assert.equal(canMarkPaymentReceived('provider','confirmed'),false)
 assert.equal(canMarkPaymentReceived(null,'completed'),false)
 // Both wrappers follow it.
 assert.equal(bookingPaymentAcknowledgementAvailable('completed','provider'),true)
 assert.equal(bookingPaymentAcknowledgementAvailable('completed','requester'),false)
 assert.equal(paymentAcknowledgementAvailable('completed','accepted','provider'),true)
 assert.equal(paymentAcknowledgementAvailable('completed','accepted','requester'),false)
 assert.equal(paymentAcknowledgementAvailable('completed','accepted',true),true)
})

test('the database uses the same single rule in both RPCs',()=>{
 const sql=readFileSync(new URL('../supabase/migrations/20261225090000_booking_completion_payment.sql',import.meta.url),'utf8')
 assert.match(sql,/function public\.can_mark_payment_received\(p_actor uuid, p_requester uuid, p_provider uuid\)[\s\S]*?select p_actor is not null and p_actor = p_provider/)
 assert.equal((sql.match(/public\.can_mark_payment_received\(v_actor,/g)||[]).length,2)
})
