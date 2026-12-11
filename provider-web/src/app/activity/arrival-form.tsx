'use client'
import {useState} from 'react'
import {useNow} from '@/lib/use-now'
import {ActionForm} from '@/components/action-form'
import {saveBookingSchedule} from './booking-schedule-actions'

// Arrival + a short grace (the schema stores an end; running-late and completion
// logic still need one). The expected finish is filled in server-side.
const GRACE_MS = 30 * 60 * 1000

function roundUpHalfHour(d: Date) {
  const r = new Date(d)
  r.setSeconds(0, 0)
  const m = r.getMinutes()
  if (m === 0 || m === 30) return r
  if (m < 30) r.setMinutes(30)
  else { r.setMinutes(0); r.setHours(r.getHours() + 1) }
  return r
}
function defaultArrival() {
  const now = new Date()
  // e.g. now 1:45 pm → round up to 2:00, which is within 15 min → 2:30 pm.
  let r = roundUpHalfHour(now)
  if (r.getTime() - now.getTime() <= 15 * 60 * 1000) r = new Date(r.getTime() + 30 * 60 * 1000)
  return r
}
function toLocal(d: Date) {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`
}

// Start from what's already agreed: the current arrival if one is set, else the
// day the requester asked for (9:00 am), else the next half hour.
export function initialArrival(current?: string | null, requested?: string | null, now = new Date()) {
  if (current) { const d = new Date(current); if (!Number.isNaN(d.getTime()) && d > now) return d }
  if (requested && /^\d{4}-\d{2}-\d{2}$/.test(requested)) {
    const [y, m, day] = requested.split('-').map(Number)
    const d = new Date(y, m - 1, day, 9, 0, 0, 0)
    if (d > now) return d
  }
  return defaultArrival()
}

export function ArrivalForm({bookingId,current=null,requested=null}:{bookingId:string;current?:string|null;requested?:string|null}){
 const [arrival, setArrival] = useState(() => toLocal(initialArrival(current, requested)))
 const now = useNow()
 const arrivalDate = new Date(arrival)
 const iso = (d: Date) => Number.isNaN(d.getTime()) ? '' : d.toISOString()
 const endIso = Number.isNaN(arrivalDate.getTime()) ? '' : new Date(arrivalDate.getTime() + GRACE_MS).toISOString()
 // now is null on the server render and hydration (not past yet), then the live time.
 const isPast = now !== null && !Number.isNaN(arrivalDate.getTime()) && arrivalDate.getTime() <= now
 // Until the live time is known (server render, hydration) the submit stays disabled.
 const blocked = now === null || isPast || Number.isNaN(arrivalDate.getTime())
 // Only the submit is blocked (submitDisabled), never the field itself: `disabled`
 // would also disable the fieldset, so a past time (even one passed through while
 // typing the date) locked the input and the provider could not correct it.
 return <ActionForm action={saveBookingSchedule} label="Confirm arrival time" submitDisabled={blocked}>
  <input name="booking_id" type="hidden" value={bookingId}/><input name="intent" type="hidden" value="arrival"/>
  <input name="start" type="hidden" value={iso(arrivalDate)}/><input name="end" type="hidden" value={endIso}/>
  <p className="muted">Enter the time in your browser&apos;s local time zone. The saved time is shown in New Zealand time to both people.</p>
  <label className="lform-field">Expected arrival *<input type="datetime-local" required value={arrival} onChange={e=>setArrival(e.target.value)}/></label>
  {isPast && <p className="form-error" role="alert">That time has already passed. Pick a time later today or another day.</p>}
  <p>The requester will be notified when you save this time.</p>
 </ActionForm>
}
