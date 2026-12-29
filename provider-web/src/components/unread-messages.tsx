'use client'

import Link from 'next/link'
import { createContext, useContext } from 'react'
import { MessageCircle } from 'lucide-react'
import { conversationHref } from '@/lib/messaging'
import type { UnreadThread, UnreadSubject } from '@shared/unreadThreads'

export const UnreadContext = createContext<UnreadThread[] | undefined>(undefined)

export function UnreadBadge({id, person}:{id:string; person:string}) {
  const thread = useContext(UnreadContext)?.find(t => t.kind === 'job' && t.id === id && t.person === person)
  return thread ? <span className="web-badge">{thread.count} unread</span> : null
}

export function UnreadMessages({kind, id, fallback}:{kind?:UnreadSubject; id?:string; fallback?:React.ReactNode}) {
  const threads = useContext(UnreadContext)
  if (!threads) return fallback || null
  const items = threads.filter(t => !kind || (t.kind === kind && t.id === id))
  if (!items.length) return null
  return <section className="unread-threads" aria-label="Unread messages" aria-live="polite">
    {items.slice(0, kind ? items.length : 2).map(t =>
      <Link key={[t.kind,t.id,t.person].join(':')} href={conversationHref(t)} prefetch={false}>
        <MessageCircle size={20} aria-hidden="true"/>
        <span>{t.label}<small>{t.count} unread · Read and reply →</small></span>
      </Link>)}
    {!kind && items.length > 2 && <Link href="/activity?view=messages&filter=unread">All unread conversations ({items.length}) →</Link>}
  </section>
}
