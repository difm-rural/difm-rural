'use client'

import { useActionState, useEffect, useId, useRef, type FormEvent } from 'react'
import { PendingNote } from '@/components/pending-note'
import { paymentAcknowledgement as copy, settlementSummary, paymentReceivedLine } from '@shared/paymentAcknowledgement'
import { markJobPaymentSorted } from '../../work-actions'

// Jobs pass bidId + jobId; bookings pass bookingId instead (same card and rules,
// mark_booking_payment_received since 20261225090000).
export function PaymentSorted({ bidId = '', jobId = '', bookingId = '', hasMessages, total, detailsSentAt, customerPaidAt, sortedAt, methodLabel, canUpdate, requesterName, sortedByName }: {
  hasMessages?: boolean
  total?: number | string | null
  detailsSentAt?: string | null
  customerPaidAt?: string | null
  bidId?: string
  jobId?: string
  bookingId?: string
  sortedAt: string | null
  actor: 'requester' | 'provider' | null
  methodLabel?: string
  canUpdate: boolean
  requesterName?: string | null
  sortedByName?: string | null
}) {
  const [state, submit, pending] = useActionState(markJobPaymentSorted, { error: '' })
  const summary = settlementSummary({total, detailsSentAt, customerPaidAt, received:!!sortedAt, provider:canUpdate})
  const justSorted = state.success === copy.sorted && !!sortedAt
  const dialog = useRef<HTMLDialogElement>(null)
  const markDialog = useRef<HTMLDialogElement>(null)
  const markTitleId = useId()
  const markDetailId = useId()
  const feedback = useRef<HTMLParagraphElement>(null)
  const submitting = useRef(false)
  const titleId = useId()
  const detailId = useId()

  useEffect(() => {
    submitting.current = false
    if (state.success || state.error) feedback.current?.focus()
  }, [state])

  function startSubmission(event: FormEvent<HTMLFormElement>, undo = false) {
    if (submitting.current || pending || !canUpdate) {
      event.preventDefault()
      return
    }
    submitting.current = true
    if (undo) dialog.current?.close()
    else markDialog.current?.close()
  }

  return (
    <section className="card payment-card">
      <h2>Payment</h2>
      {sortedAt && <p role={justSorted ? "status" : undefined} tabIndex={justSorted ? -1 : undefined} ref={justSorted ? feedback : undefined}><strong>{paymentReceivedLine(sortedAt, sortedByName)}</strong></p>}
      {summary.price && <p><strong>{summary.price}</strong></p>}
      {summary.status && <p>{summary.status}</p>}
      {summary.next && <p>{summary.next}</p>}
      <p className="muted">Rural Connections doesn&apos;t handle or verify payments.</p>
      {methodLabel && <p>Agreed method: {methodLabel}</p>}
      {hasMessages && <p><a className="card-link" href="#conversation">View messages</a></p>}
      {canUpdate && (!summary.free || sortedAt) && (sortedAt ? (
        <button type="button" className="lform-cancel payment-ack-button" disabled={pending} onClick={() => dialog.current?.showModal()}>
          {pending ? 'Saving…' : copy.undo}
        </button>
      ) : (
        <button type="button" className="lform-save payment-ack-button" disabled={pending} onClick={() => markDialog.current?.showModal()}>
          {pending ? 'Saving…' : bookingId ? copy.mark : copy.jobPrompt}
        </button>
      ))}
      {/* Marking notifies the requester (notice + chat line), so confirm first. */}
      <dialog ref={markDialog} className="publishing-location-dialog" aria-labelledby={markTitleId} aria-describedby={markDetailId}>
        <h2 id={markTitleId}>{copy.markTitle}</h2>
        <p id={markDetailId}>{copy.jobCheck + copy.markDetail(requesterName)}</p>
        <form action={submit} onSubmit={event => startSubmission(event)} className="lform-actions">
          {bookingId ? <input type="hidden" name="booking_id" value={bookingId} /> : <><input type="hidden" name="bid_id" value={bidId} />
          <input type="hidden" name="job_id" value={jobId} /></>}
          <button type="button" autoFocus className="lform-cancel payment-ack-button" onClick={() => markDialog.current?.close()}>Cancel</button>
          <button type="submit" className="lform-save payment-ack-button" disabled={pending}>{copy.markConfirm}</button>
        </form>
      </dialog>
      {canUpdate && <PendingNote pending={pending}/>}
      <dialog ref={dialog} className="publishing-location-dialog" aria-labelledby={titleId} aria-describedby={detailId}>
        <h2 id={titleId}>{copy.undoTitle}</h2>
        <p id={detailId}>{copy.undoDetail}</p>
        <form action={submit} onSubmit={event => startSubmission(event, true)} className="lform-actions">
          {bookingId ? <input type="hidden" name="booking_id" value={bookingId} /> : <><input type="hidden" name="bid_id" value={bidId} />
          <input type="hidden" name="job_id" value={jobId} /></>}
          <input type="hidden" name="undo" value="true" />
          <button type="button" autoFocus className="lform-cancel payment-ack-button" onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="lform-save payment-ack-button" disabled={pending}>{copy.undoConfirm}</button>
        </form>
      </dialog>
      {state.success && !justSorted && <p className="home-clear" role="status" tabIndex={-1} ref={feedback}>{state.success}</p>}
      {state.error && <p className="form-error" role="alert" tabIndex={-1} ref={feedback}>{state.error}</p>}
    </section>
  )
}
