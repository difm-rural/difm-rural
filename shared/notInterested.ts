// "Not interested": a provider passes on an open job they haven't offered on.
// Stored privately as job_answer_checks.choice = 'not_offering' (only the
// provider can read their own row); the requester isn't told and nothing is
// posted. Undo deletes the row. Shared by the app (JobDetailScreen) and the
// web console (/jobs/[id]).

export const NOT_INTERESTED = {
  action: 'Not interested',
  confirmTitle: 'Not interested in this job?',
  confirmBody: "The requester isn't told, and you can undo this.",
  confirm: 'Yes, not interested',
  cancel: 'Cancel',
  passed: 'You passed on this job',
  undo: 'Undo',
} as const

export const PASSED_CHOICE = 'not_offering'

// You can pass on someone else's open job while you have no offer on it.
export function canPassOnJob({ own, hasOffer, status }: { own: boolean; hasOffer: boolean; status?: string | null }): boolean {
  return !own && !hasOffer && status === 'open'
}

// Passed shows instead of the offer form; an offer you made anyway wins.
export function hasPassed(choice: string | null | undefined, hasOffer: boolean): boolean {
  return !hasOffer && choice === PASSED_CHOICE
}
