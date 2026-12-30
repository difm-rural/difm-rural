// A filled job seen by a provider whose offer wasn't selected. Shared by the
// app (JobDetailScreen) and the web console (/jobs/[id]). The winner is never
// named here.

export const NOT_SELECTED = {
  eyebrow: 'Not selected',
  title: 'This job went to another provider.',
  body: "Your offer wasn't selected.",
} as const

// Awarded to someone else: your offer was declined and the job moved on
// (a cancelled job keeps its own cancelled view).
export function isNotSelectedView({ own, offerStatus, jobStatus }: { own: boolean; offerStatus?: string | null; jobStatus?: string | null }): boolean {
  return !own && offerStatus === 'rejected' && !!jobStatus && jobStatus !== 'open' && jobStatus !== 'paused' && jobStatus !== 'cancelled'
}

// Live updates only matter while the job is open or to someone with a part in it.
export function showLiveRefresh({ jobStatus, hasRole }: { jobStatus?: string | null; hasRole: boolean }): boolean {
  return jobStatus === 'open' || hasRole
}

// On a closed job, removed questions fold into one muted line.
export function removedQuestionsLine(count: number): string | null {
  return count > 0 ? `${count} removed` : null
}

// A withdrawal describes your offer. Only the visible job determines whether
// someone else has since taken the work. A later offer takes precedence.
export function withdrawalSummary(reason?: string | null, status?: string | null, hasOffer = false) {
  if (!reason || hasOffer) return null
  const message = status === 'open' ? 'The job has reopened for offers.'
    : status === 'cancelled' ? 'The requester cancelled this job.'
    : status === 'completed' ? 'This job has been completed.'
    : ['accepted', 'in_progress', 'awaiting_completion'].includes(status || '')
      ? 'The requester accepted another offer.'
      : 'The requester decides whether to re-list. The current job status is unavailable.'
  return { title: 'You withdrew from this job', reason, message }
}
