'use client'
import {useState} from 'react'
import {WORK_DATE_AHEAD_TEXT, workDateAhead, workDateBounds} from '@shared/bookingCompletion'

// Mark complete on a booking: the day the work was done, prefilled by the page
// (arrival / delivery / requested day, else today). Like jobs, a day still
// ahead is allowed but warned about, with the same extra tick.
// earlyNote: the job-style warning when the agreed arrival is still ahead; shown
// instead of the date warning (never both, so there is one tick at most).
export function WorkDateField({initial,earlyNote=null}:{initial:string;earlyNote?:string|null}){
 const [day,setDay]=useState(initial)
 const ahead=workDateAhead(day)
 const {min,max}=workDateBounds()
 return <>
  <label className="lform-field">Work done on *<input type="date" name="work_date" required min={min} max={max} value={day} onChange={e=>setDay(e.target.value)}/></label>
  {(ahead||earlyNote)&&<><p className="home-load-error" role="note">{ahead?WORK_DATE_AHEAD_TEXT:earlyNote}</p><label className="activity-confirm"><input type="checkbox" required/> Yes, the work is already done.</label></>}
 </>
}
