'use client'

import { useState } from 'react'

export function FinalTotal({booking}: {booking: boolean}) {
  const [total, setTotal] = useState('')
  return <>
    <label className="lform-field">Final total (NZD, optional)
      <input name="final_total" type="number" min={booking?'0.01':'0'} max={booking?'999999.99':'99999999.99'}
        step="0.01" inputMode="decimal" value={total} onChange={event => setTotal(event.currentTarget.value)}/>
      <small>Leave blank to keep the agreed price. Changes go to the customer for approval. Enter the full amount, not the difference.</small>
    </label>
    {total && <label className="activity-confirm">
      <input key={total} type="checkbox" name="agreed_total" value={total} required/>
      I agreed the final total of NZD ${Number(total).toFixed(2)} with the customer.
    </label>}
  </>
}
