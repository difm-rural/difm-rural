'use client'

import { useState } from 'react'

export function FinalTotal({booking}: {booking: boolean}) {
  const [total, setTotal] = useState('')
  return <>
    <label className="lform-field">Final total (NZD, optional)
      <input name="final_total" type="number" min={booking?'0.01':'0'} max={booking?'999999.99':'99999999.99'}
        step="0.01" inputMode="decimal" value={total} onChange={event => setTotal(event.currentTarget.value)}/>
      <small>Agree any changes directly with the customer first. Enter the full amount. They’ll be asked to confirm the new total.</small>
    </label>
    {total && <label className="activity-confirm">
      <input key={total} type="checkbox" name="agreed_total" value={total} required/>
      I agreed the final total of NZD ${Number(total).toFixed(2)} with the customer.
    </label>}
  </>
}
