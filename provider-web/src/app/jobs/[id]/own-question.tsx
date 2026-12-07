'use client'
import { useActionState, useId, useRef, useState } from 'react'
import { ActionForm } from '@/components/action-form'
import { QUESTION_MAX_LENGTH, REMOVE_QUESTION_CONFIRM } from '@shared/jobQuestions'
import { editJobQuestion, removeJobQuestion } from '../../work-actions'

// The text of a question you asked, with Edit (only while unanswered) and
// Remove. Editing is inline, prefilled, with the same length limit and
// private-details warning as asking. Remove asks first.
export function OwnQuestion({ jobId, questionId, question, canEdit, canRemove }: {
  jobId: string; questionId: string; question: string; canEdit: boolean; canRemove: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [removeState, remove, removing] = useActionState(removeJobQuestion, { error: '' })
  const dialog = useRef<HTMLDialogElement>(null), removeForm = useRef<HTMLFormElement>(null), titleId = useId(), hintId = useId()

  if (editing && canEdit) {
    return <ActionForm action={editJobQuestion} label="Save" pendingLabel="Saving…" contactWarning={{ context: 'question', jobId }}
      onSuccess={() => setEditing(false)}
      secondary={<button type="button" className="lform-cancel" onClick={() => setEditing(false)}>Cancel</button>}>
      <input type="hidden" name="job_id" value={jobId}/>
      <input type="hidden" name="question_id" value={questionId}/>
      <label className="lform-field">Edit your question<small id={hintId} className="muted">Questions and answers are public. Keep phone numbers, exact addresses and other private details out of them.</small>
        <textarea name="question" rows={3} maxLength={QUESTION_MAX_LENGTH} required defaultValue={question} aria-describedby={hintId} autoFocus/>
      </label>
    </ActionForm>
  }

  return <>
    <p className="work-description">{question}</p>
    {(canEdit || canRemove) && <div className="lform-actions">
      {canEdit && <button type="button" className="lform-cancel" onClick={() => setEditing(true)} disabled={removing}>Edit</button>}
      {canRemove && <button type="button" className="lform-cancel" onClick={() => dialog.current?.showModal()} disabled={removing}>{removing ? 'Removing…' : 'Remove'}</button>}
    </div>}
    {removeState.error && <p className="form-error" role="alert">{removeState.error}</p>}
    {canRemove && <>
      <form ref={removeForm} action={remove} hidden>
        <input type="hidden" name="job_id" value={jobId}/>
        <input type="hidden" name="question_id" value={questionId}/>
      </form>
      <dialog className="publishing-location-dialog" ref={dialog} aria-labelledby={titleId}>
        <h2 id={titleId}>{REMOVE_QUESTION_CONFIRM.title}</h2>
        <p>{REMOVE_QUESTION_CONFIRM.body}</p>
        <div className="lform-actions">
          <button type="button" className="lform-cancel" onClick={() => dialog.current?.close()} autoFocus>{REMOVE_QUESTION_CONFIRM.keep}</button>
          <button type="button" className="lform-save" onClick={() => { dialog.current?.close(); removeForm.current?.requestSubmit() }}>{REMOVE_QUESTION_CONFIRM.remove}</button>
        </div>
      </dialog>
    </>}
  </>
}
