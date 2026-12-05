'use client'
import { useActionState, useEffect, useRef, type FormEvent, type ReactNode } from 'react'
import { LoaderCircle } from 'lucide-react'
import { PendingNote } from './pending-note'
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
export function ActionForm({ action, label, children, disabled=false, submitDisabled=false, pendingLabel='Saving…', pendingMessage, closeOnSuccess=false }: {
  action: (state: ActionState, data: FormData) => Promise<ActionState>; label: string; children?: ReactNode; disabled?:boolean; submitDisabled?:boolean; pendingLabel?:string; pendingMessage?:string; closeOnSuccess?:boolean
}) {
  const [state, submit, pending] = useActionState(action, { error: '' })
  const formRef = useRef<HTMLFormElement>(null)
  useEffect(() => { if (closeOnSuccess && state.success) { const box = formRef.current?.closest('details'); if (box) box.open = false } }, [state, closeOnSuccess])
  const guardSubmit = useSubmitGuard(state, pending || disabled || submitDisabled)
  return <form ref={formRef} action={submit} onSubmit={guardSubmit} aria-busy={pending} className="lform"><fieldset disabled={pending || disabled} className="work-fieldset">{children}</fieldset>
    {state.error && <p className="form-error" role="alert">{state.error}</p>}
    {state.success && <p className="home-clear" role="status">{state.success}</p>}
    <button className="lform-save" disabled={pending || disabled || submitDisabled}>{pending ? <><LoaderCircle className="spin" size={15} aria-hidden="true"/>{pendingLabel}</> : label}</button>
    {pendingMessage ? <p className="muted" role="status">{pending ? pendingMessage : ''}</p> : <PendingNote pending={pending}/>}
  </form>
}
