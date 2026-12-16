import { withdrawalSummary } from './notSelected'

export const workFilters = [
  { key: 'all', label: 'All' },
  { key: 'completed', label: 'Completed' },
  { key: 'withdrawn', label: 'Withdrawn' },
  { key: 'not-selected', label: 'Not selected' },
  { key: 'cancelled', label: 'Cancelled' },
] as const

export function historyFilter(value?: string) {
  return workFilters.find(filter => filter.key === value) ?? workFilters[0]
}

type Job = { id: string; title?: string | null; status?: string | null }
type Bid = { job_id: string; status: string }
type Receipt = { job_id: string; reason: string; withdrawn_at: string }

export function pastOffers<T extends Bid>(offers: T[], receipts: Receipt[], jobs: Map<string, Job>) {
  const rows: {
    id: string; title: string; status?: string | null; outcome: string
    offer?: T; reason?: string; withdrawnAt?: string; message?: string
  }[] = []
  const current = new Set(offers.map(offer => offer.job_id))
  for (const receipt of receipts) {
    const id = receipt.job_id
    const job = jobs.get(id)
    const summary = withdrawalSummary(receipt.reason, job?.status, current.has(id))
    if (summary) rows.push({
      id, title: job?.title || 'Job', status: job?.status, outcome: 'withdrawn',
      reason: summary.reason, message: summary.message, withdrawnAt: receipt.withdrawn_at,
    })
  }
  for (const offer of offers) {
    const id = offer.job_id
    const job = jobs.get(id)
    const status = job?.status
    if ((offer.status === 'pending' && status === 'open') ||
        (offer.status === 'accepted' && status === 'accepted')) continue
    const outcome = status === 'cancelled' ? 'cancelled'
      : offer.status === 'rejected' ? 'not-selected'
      : status === 'completed' && offer.status === 'accepted' ? 'completed' : 'unavailable'
    rows.push({ id, title: job?.title || 'Job', status, outcome, offer })
  }
  return rows
}

export function outcomeLabel(outcome: string) {
  return workFilters.find(filter => filter.key === outcome)?.label ?? 'Status unavailable'
}
