import { activityRelated } from './activityPages'
import { withdrawalSummary } from './notSelected'

export const workFilters = [
  { key: 'all', label: 'All' },
  { key: 'reviews', label: 'Reviews due' },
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

// History covers all completed work. Home's 30-day reminder window and the
// 14-day blind publication period do not limit when someone may review.
type Subject = {id:string;status?:string|null;outcome?:string}
type ReviewKey = {job_id?:string|null;booking_id?:string|null}

export function historyOptions(work:boolean, count:number|null) {
  return workFilters.filter(f=>work || ['all','reviews','completed'].includes(f.key))
    .map(f=>({...f,label:f.key==='reviews' && count!=null ? 'Reviews due ('+count+')' : f.label}))
}

export async function reviewsDue(client:any, user:string, role:'requester'|'provider',
  jobs:Subject[], bookings:Subject[]) {
  const jobIds=jobs.filter(j=>(j.outcome??j.status)==='completed').map(j=>j.id)
  const bookingIds=bookings.filter(b=>b.status==='completed').map(b=>b.id)
  const lookup=(column:'job_id'|'booking_id',ids:string[],skip:boolean)=>
    activityRelated<ReviewKey>(ids,batch=>client.from(skip?'review_prompt_dismissals':'reviews')
      .select(column).eq(skip?'user_id':'reviewer_id',user).eq('reviewer_role',role)
      .in(column,batch).order(column),column)
  const [writtenJobs,skippedJobs,writtenBookings,skippedBookings,winners]=await Promise.all([
    lookup('job_id',jobIds,false),lookup('job_id',jobIds,true),
    lookup('booking_id',bookingIds,false),lookup('booking_id',bookingIds,true),
    role==='requester'?activityRelated<ReviewKey>(jobIds,batch=>client.from('bids')
      .select('job_id').eq('status','accepted').in('job_id',batch).order('job_id'),'job_id'):null,
  ])
  if(writtenJobs.error||skippedJobs.error||writtenBookings.error||skippedBookings.error||winners?.error)return null
  const due=new Set<string>()
  for(const id of winners?winners.data.map(b=>b.job_id):jobIds)if(id)due.add('job:'+id)
  for(const id of bookingIds)due.add('booking:'+id)
  for(const row of [...writtenJobs.data,...skippedJobs.data])due.delete('job:'+row.job_id)
  for(const row of [...writtenBookings.data,...skippedBookings.data])due.delete('booking:'+row.booking_id)
  return due
}
