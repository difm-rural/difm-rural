// When the web shell's backup checks may refresh the whole page.
//
// Badge counts are always re-read. A page refresh re-renders the server page
// (and, before this rule, rebuilt maps and reset scroll-linked UI every 15s),
// so it happens only when something may really have changed:
//   interval: realtime is down AND the unread counts moved since the last check.
//   focus / tab shown again: the counts moved, or the tab was hidden > 60s.
// While realtime is subscribed, changes arrive through it instead.

export const BACKUP_INTERVAL_MS = 15000
export const LONG_HIDDEN_MS = 60000

export type CheckSource = 'interval' | 'focus'

export function backupPageRefresh({source, realtimeLive, countsChanged, hiddenMs = 0}: {
  source: CheckSource
  realtimeLive: boolean
  countsChanged: boolean
  hiddenMs?: number
}): boolean {
  if (source === 'interval') return !realtimeLive && countsChanged
  return countsChanged || hiddenMs > LONG_HIDDEN_MS
}

export type AlertCounts = {messages: number; notifications: number}
export const countsKey = (counts: AlertCounts) => counts.messages + '/' + counts.notifications
