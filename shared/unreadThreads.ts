export type UnreadSubject = 'job' | 'booking' | 'listing'
export type UnreadThread = {
  kind: UnreadSubject
  id: string
  person: string
  label: string
  count: number
}

type Row = { body?: string | null; metadata: Record<string, unknown> | null }

// Rows arrive newest first. Use the notification label, never private chat content.
export function unreadThreads(rows: Row[]): UnreadThread[] {
  const groups = new Map<string, UnreadThread>()
  for (const row of rows) {
    const m = row.metadata
    if (!m || typeof m.sender_id !== 'string' || !m.sender_id) continue
    const kind = m.booking_id ? 'booking' : m.job_id ? 'job' : 'listing'
    const id = m.booking_id || m.job_id || m.service_id
    if (typeof id !== 'string' || !id) continue
    const key = [kind, id, m.sender_id].join(':')
    const existing = groups.get(key)
    if (existing) existing.count++
    else groups.set(key, { kind, id, person: m.sender_id, label: row.body || 'New private message', count: 1 })
  }
  return [...groups.values()]
}
