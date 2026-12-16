'use client'
import { useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'

export function LiveRefresh({watchOpen=false}:{watchOpen?:boolean}={}) {
  const router = useRouter()
  const [pending, startTransition] = useTransition()
  useEffect(() => {
    if (!watchOpen) return
    const check = () => { if (document.visibilityState === 'visible') router.refresh() }
    const timer = window.setInterval(check, 30000)
    document.addEventListener('visibilitychange', check)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [router, watchOpen])
  return <button type="button" className="lform-cancel" onClick={() => startTransition(() => router.refresh())} disabled={pending}>
    <RefreshCw size={15} className={pending ? 'spin' : ''} /> {pending ? 'Refreshing…' : 'Refresh'}
  </button>
}
