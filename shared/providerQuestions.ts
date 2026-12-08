// A provider's own questions on open jobs, for My Work Home. Pure (no supabase,
// no React); src/lib/nextMove.js loads the rows and turns these into items.
//
//   asked     a question still waiting for an answer → On the go,
//             "Question asked · waiting on Sam".
//   answered  an answer came in after the provider's offer (or there is no
//             offer yet), and they haven't said "No change needed" since →
//             Needs attention, "Question answered · make or update your offer".
//             Clears when the offer is made or edited (bids.created_at /
//             edited_at after the answer) or when the provider chooses on the
//             job page after the answer: "No change needed" (choice no_change)
//             or "Not making an offer" (not_offering); either choice clears.
//   passed    "Not interested" (choice not_offering, any time): the job drops
//             out entirely, so a later answer doesn't bring a nudge back.
//
// Only open jobs are passed in, so when a job is accepted by someone else,
// cancelled or completed, its asked / offer / answered items all drop.
import type { NextMove } from './nextMove.ts'

type Question = { id: string; job_id: string; answer?: string | null; answered_at?: string | null; created_at?: string | null }
type Bid = { job_id: string; status?: string | null; created_at?: string | null; edited_at?: string | null }
type Check = { job_id: string; checked_at?: string | null; choice?: 'no_change' | 'not_offering' | null }

export type QuestionState = {
  jobId: string
  state: 'asked' | 'answered'
  questionId: string
  // When the state last changed, for ranking.
  at: string | null
}

const time = (value?: string | null) => (value ? new Date(value).getTime() || 0 : 0)
const first = (name?: string | null) => String(name ?? '').trim().split(/\s+/)[0] || 'the requester'

// One state per job (the jobs passed in are the open ones the viewer can see).
export function providerQuestionStates(questions: Question[] = [], openJobIds: Iterable<string> = [], bids: Bid[] = [], checks: Check[] = []): QuestionState[] {
  const open = new Set(openJobIds)
  const byJob = new Map<string, Question[]>()
  questions.filter(q => open.has(q.job_id)).forEach(q => byJob.set(q.job_id, [...(byJob.get(q.job_id) || []), q]))
  const offerAt = new Map<string, number>()
  bids.filter(b => b.status !== 'rejected').forEach(b => offerAt.set(b.job_id, Math.max(offerAt.get(b.job_id) || 0, time(b.created_at), time(b.edited_at))))
  const checkedAt = new Map<string, number>()
  checks.forEach(c => checkedAt.set(c.job_id, Math.max(checkedAt.get(c.job_id) || 0, time(c.checked_at))))
  const passed = new Set(checks.filter(c => c.choice === 'not_offering').map(c => c.job_id))

  const states: QuestionState[] = []
  byJob.forEach((list, jobId) => {
    if (passed.has(jobId)) return
    const answered = list.filter(q => q.answer).sort((a, b) => time(b.answered_at) - time(a.answered_at))
    const latest = answered[0]
    const answerAt = latest ? time(latest.answered_at) || 1 : 0
    if (latest && (offerAt.get(jobId) || 0) < answerAt && (checkedAt.get(jobId) || 0) < answerAt) {
      states.push({ jobId, state: 'answered', questionId: latest.id, at: latest.answered_at || null })
      return
    }
    const waiting = list.filter(q => !q.answer).sort((a, b) => time(b.created_at) - time(a.created_at))[0]
    if (waiting) states.push({ jobId, state: 'asked', questionId: waiting.id, at: waiting.created_at || null })
  })
  return states
}

const nextMove = (fields: Omit<NextMove, 'badgeShort' | 'badgeTone' | 'actionLabel'> & { actionLabel?: string | null }): NextMove =>
  ({ actionLabel: null, ...fields, badgeShort: fields.badge, badgeTone: fields.needsAction ? 'attention' : 'muted' })

export function questionNextMove(state: QuestionState['state'], requesterName?: string | null): NextMove {
  const name = first(requesterName)
  return state === 'answered'
    ? nextMove({ label: 'Question answered', badge: 'Waiting on you', detail: 'Question answered · make or update your offer',
        needsAction: true, tone: 'attention', icon: 'chatbubble-ellipses-outline', actionLabel: 'View answer' })
    : nextMove({ label: `Waiting on ${name} to answer`, badge: `Waiting on ${name}`, detail: `Question asked · waiting on ${name}`,
        needsAction: false, tone: 'waiting', icon: 'chatbubble-ellipses-outline' })
}

// The job page focus for a question item: the provider's own question, or the
// answer (with the offer action below it).
export const questionFocus = (state: QuestionState['state']) => (state === 'answered' ? 'answer' : 'question')
