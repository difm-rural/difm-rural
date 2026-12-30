import type { BookingRecord } from './booking-detail'
export type WorkKind = 'job' | 'booking'
export type WorkRole = 'requester' | 'provider'
export type ActivityWork = {
  id: string; kind: WorkKind; status: string; requesterId: string; providerId: string | null;
  title: string; location: string | null; notes: string | null;
  cancellationReason?: string | null; cancellationNote?: string | null;
  booking?:BookingRecord;
  serviceId?: string; listingKind?: string; closedAt?: string | null;
  // Jobs: false until the provider has confirmed (set an arrival time). Mark
  // complete waits for it. Undefined (not looked up) keeps the old behaviour.
  confirmed?: boolean;
}
export type WorkAction = 'complete' | 'cancel' | 'withdraw' | 'withdraw_job' | 'request_cancel' | 'confirm_cancel' | 'close_grazing' | 'relist_grazing' | 'relist' | 'review'
export function workRole(work: ActivityWork, userId: string): WorkRole | null {
  if (work.requesterId === userId) return 'requester'
  if (work.providerId === userId) return 'provider'
  return null
}
export function workActions(work: ActivityWork, userId: string): WorkAction[] {
  const role = workRole(work, userId)
  if (!role) return []
  if (work.status === 'completed') return [
    ...(work.providerId ? ['review' as const] : []),
    ...(role === 'provider' && work.listingKind === 'grazing' && work.closedAt ? ['relist' as const] : []),
  ]
  if (work.kind === 'job') {
    if (role === 'requester' && ['open', 'accepted'].includes(work.status)) return ['cancel']
    // The accepted provider can always back out (the requester decides whether to re-list).
    if (role === 'provider' && work.status === 'accepted') return work.confirmed === false ? ['withdraw_job'] : ['complete', 'withdraw_job']
  } else {
    if (role === 'requester') {
      if (['pending', 'quote_sent'].includes(work.status)) return ['withdraw']
      if (['confirmed', 'in_progress'].includes(work.status)) return ['request_cancel']
    } else {
      if (work.status === 'cancellation_requested') return ['confirm_cancel']
      if (['confirmed', 'in_progress'].includes(work.status)) return work.listingKind === 'grazing' ? ['close_grazing', 'relist_grazing'] : ['complete']
    }
  }
  return []
}
export function activityIsActive(kind: WorkKind | 'offer', status: string, jobStatus?: string) {
  if (kind === 'offer') return (status === 'pending' && jobStatus === 'open') || (status === 'accepted' && jobStatus === 'accepted')
  return (kind === 'job' ? ['open','accepted','paused'] : ['pending','quote_sent','confirmed','in_progress','awaiting_completion','cancellation_requested']).includes(status)
}
