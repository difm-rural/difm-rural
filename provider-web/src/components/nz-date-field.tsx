'use client'
import {useState} from 'react'
import {parseNzDate} from '@shared/dates'
import {nzInputDate,nzLongDate} from '@shared/bookingPayment'

// A date typed as dd/mm/yyyy (NZ order, whatever the browser's language),
// shown in full underneath ("Mon 7 Dec 2026"). Submits the ISO date under
// `name`; a date before `min` (also ISO) is refused here and by the database.
export function NzDateField({name,label,defaultValue=null,min,required=false}:{name:string;label:string;defaultValue?:string|null;min?:string;required?:boolean}){
 const [text,setText]=useState(()=>nzInputDate(defaultValue))
 const iso=parseNzDate(text)
 const early=!!(iso&&min&&iso<min)
 const invalid=!!text.trim()&&(!iso||early)
 const message=!text.trim()?'Enter the date as dd/mm/yyyy':!iso?'Enter the date as dd/mm/yyyy, e.g. 07/12/2026':early?'Choose a date from today on.':nzLongDate(iso)
 return <label className="lform-field">{label}
  <input type="text" inputMode="numeric" placeholder="dd/mm/yyyy" autoComplete="off" value={text} onChange={e=>setText(e.target.value)}
   required={required} aria-invalid={invalid||undefined} aria-describedby={name+'-caption'}/>
  <input type="hidden" name={name} value={iso&&!early?iso:''}/>
  <small id={name+'-caption'} className="muted" aria-live="polite">{message}</small>
 </label>
}
