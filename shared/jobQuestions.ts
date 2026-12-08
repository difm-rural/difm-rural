// Questions on a job: what the author can do with their own, and how a removed
// or edited one reads. Shared by the app (JobDetailScreen, ManageTaskScreen)
// and the web console (/jobs/[id]). The rules themselves are enforced by the
// database (edit_job_question / remove_job_question); these only decide what
// to show. Reads come from job_questions_public, where a removed question has
// no text, author or answer.

export const QUESTION_MAX_LENGTH = 2000
export const REMOVED_QUESTION_TEXT = 'A question was removed'
export const EDITED_LABEL = 'edited'
export const REMOVE_QUESTION_CONFIRM = {
  title: 'Remove your question?',
  body: "This can't be undone.",
  remove: 'Remove',
  keep: 'Keep question',
} as const

export type JobQuestionRow = {
  id: string
  asker_id?: string | null
  question?: string | null
  answer?: string | null
  edited_at?: string | null
  removed_at?: string | null
  parent_id?: string | null
}

export function isRemovedQuestion(question: Pick<JobQuestionRow, 'removed_at'> | null | undefined): boolean {
  return !!question?.removed_at
}

// Questions that still count (the "N questions" count, unanswered counts).
export function liveQuestions<T extends Pick<JobQuestionRow, 'removed_at'>>(questions: T[] | null | undefined): T[] {
  return (questions || []).filter(question => !isRemovedQuestion(question))
}

// The "N questions" count on a job: top-level posts that weren't removed.
// A follow-up under your own question belongs to that question.
export function questionCount(questions: Pick<JobQuestionRow, 'removed_at' | 'parent_id'>[] | null | undefined): number {
  return liveQuestions(questions).filter(question => !question.parent_id).length
}

// Who posted, kept neutral: "You" for your own, otherwise their name.
export function questionAuthorName(askerId: string | null | undefined, viewerId: string | null | undefined, name?: string | null): string {
  if (askerId && viewerId && askerId === viewerId) return 'You'
  return (name || '').trim() || 'Community member'
}

// Answer boxes nudge the requester to answer point by point.
export const ANSWER_PLACEHOLDER = 'Answer each point on its own line'

// Your question got an answer you haven't seen: the "question_answered"
// notice for it is still unread. Read the ids before opening the job marks
// those notices read, so the badge shows on that visit and is gone after.
export const NEW_ANSWER_LABEL = 'New answer'
export function newAnswerQuestionIds(notices: { metadata?: { question_id?: unknown } | null }[] | null | undefined): Set<string> {
  return new Set((notices || []).map(notice => notice?.metadata?.question_id).filter((id): id is string => typeof id === 'string' && !!id))
}

// "<name> · <date>", plus " · edited" when the database marked it edited.
export function questionByline(name: string, date: string, edited = false): string {
  return [name, date, edited ? EDITED_LABEL : ''].filter(Boolean).join(' · ')
}

// "edited" shows only when the database set edited_at (edits more than five
// minutes after posting); a removed question shows nothing.
export function isEditedQuestion(question: Pick<JobQuestionRow, 'edited_at' | 'removed_at'> | null | undefined): boolean {
  return !!question?.edited_at && !isRemovedQuestion(question)
}

export function questionAuthorActions(question: JobQuestionRow | null | undefined, userId: string | null | undefined) {
  const mine = !!question && !!userId && !isRemovedQuestion(question) && question.asker_id === userId
  return { edit: mine && !question?.answer, remove: mine }
}

// Same rule as asking: some text, at most QUESTION_MAX_LENGTH characters.
export function questionTextError(text: unknown): string {
  const value = String(text ?? '').trim()
  if (!value || value.length > QUESTION_MAX_LENGTH) return 'Write a question of up to 2,000 characters.'
  return ''
}
