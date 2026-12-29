'use client'
import { useActionState, useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { PendingNote } from './pending-note'
import { useContactDetailsWarning, type ContactWarningContext } from './contact-details-warning'
export type ActionState = { error: string; success?: string }

export function useSubmitGuard(state: ActionState, blocked: boolean) {
  const submitting = useRef(false)
  useEffect(() => { submitting.current = false }, [state])
  return (event: FormEvent<HTMLFormElement>) => {
    if (blocked || submitting.current) event.preventDefault()
    else submitting.current = true
  }
}

// closeOnSuccess: after a successful save, close the <details> the form sits in
// (so an answer box doesn't stay open inviting a second, duplicate save).
// onSuccess: called once after each successful save.
// secondary: an extra control (e.g. Cancel) shown beside the save button.
// contactWarning: before posting public text (the field named by its context),
// ask once if it seems to hold a phone number or email address.
export function ActionForm({ action, label, children, disabled=false, submitDisabled=false, pendingLabel='Saving…', pendingMessage, closeOnSuccess=false, contactWarning, onSuccess, secondary }: {
  action: (state: ActionState, data: FormData) => Promise<ActionState>; label: string; children?: ReactNode; disabled?:boolean; submitDisabled?:boolean; pendingLabel?:string; pendingMessage?:string; closeOnSuccess?:boolean; contactWarning?:ContactWarningContext; onSuccess?:()=>void; secondary?:ReactNode
}) {
  const [state, submit, pending] = useActionState(action, { error: '' })
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { if (closeOnSuccess && state.success) { const box = formRef.current?.closest('details'); if (box) box.open = false } }, [state, closeOnSuccess])
  const succeeded = useRef(onSuccess)
  useEffect(() => { succeeded.current = onSuccess })
  useEffect(() => { if (state.success) succeeded.current?.() }, [state])
  const guardSubmit = useSubmitGuard(state, pending || disabled || submitDisabled)
  const warning = useContactDetailsWarning(contactWarning), confirmed = useRef(false)
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    const field = contactWarning && event.currentTarget.elements.namedItem(contactWarning.context)
    const asked = !confirmed.current && !pending && field instanceof HTMLTextAreaElement ? warning.check(field.value) : null
    confirmed.current = false
    if (asked) {
      event.preventDefault()
      void asked.then(post => {
        if (post) { confirmed.current = true; formRef.current?.requestSubmit() }
        else if (field instanceof HTMLTextAreaElement) field.focus()
      })
      return
    }
    guardSubmit(event)
  }
  return <form ref={formRef} action={submit} onSubmit={onSubmit} onKeyDown={event=>{
    if(event.key!=='Escape'||pending||event.defaultPrevented)return
    const details=event.currentTarget.closest<HTMLDetailsElement>('details.activity-action')
    if(!details?.open)return
    event.preventDefault()
    details.open=false
    details.querySelector('summary')?.focus()
  }} aria-busy={pending} className="lform"><fieldset disabled={pending || disabled} className="work-fieldset">{children}</fieldset>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.success && <p className="home-clear" role="status">{state.success}</p>}
    <button className="lform-save" disabled={pending || disabled || submitDisabled}>{pending ? <><LoaderCircle className="spin" size={15} aria-hidden="true"/>{pendingLabel}</> : label}</button>
    {secondary}
    {pendingMessage ? <p className="muted" role="status">{pending ? pendingMessage : ''}</p> : <PendingNote pending={pending}/>}
    {warning.prompt}
  </form>
}
