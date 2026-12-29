'use client'
import { unreadThreads, type UnreadThread } from '@shared/unreadThreads'
import { useEffect, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { createClient, refreshRealtimeAuth } from '@/lib/supabase/client'
import { isLiveThreadRow, liveChannel } from '@/lib/realtime'
import { BACKUP_INTERVAL_MS, backupPageRefresh, countsKey, type CheckSource } from '@/lib/alert-refresh'

// Last known badge counts, per signed-in account, for an instant bell on page load.
const CACHE_KEY='rc:alert-counts'

type Change = { table?: string; new?: Record<string, unknown> | null }

export function useWebAlerts(enabled=true,refreshPage=true){
  const router=useRouter()
  const pathname=usePathname()
  const [counts,setCounts]=useState<{messages:number;notifications:number;threads?:UnreadThread[]}|null>(null)
  // Each job / booking page marks its notifications read while it renders, and
  // the shell isn't remounted on client navigation: recount once it has.
  useEffect(()=>{
    if(!enabled)return
    const t=setTimeout(()=>window.dispatchEvent(new Event('rural-read-change')),1200)
    return ()=>clearTimeout(t)
  },[pathname,enabled])
  useEffect(()=>{
    if(!enabled)return
    const client=createClient();let alive=true;let stopChannel:(()=>void)|undefined
    let timer:ReturnType<typeof setTimeout>|undefined;let recount:ReturnType<typeof setTimeout>|undefined
    let busy=false;let again=false;let pageRefresh=false
    // Realtime subscribed? While it is, the backup checks only re-count badges.
    let realtimeLive=false
    // Unread counts at the last check, and whether they have moved since.
    let lastCounts:string|null=null;let countsMoved=false
    let check:ReturnType<typeof setTimeout>|undefined;let checkSource:CheckSource|null=null;let checkHidden=0
    let hiddenAt:number|null=document.visibilityState==='hidden'?Date.now():null
    async function refreshCounts():Promise<void>{
      if(document.visibilityState!=='visible')return
      // A change during a count in flight must not be dropped (that left the bell
      // one or two ahead until the next page load): count again afterwards.
      if(busy){again=true;return}
      busy=true;again=false
      try{
        // The local session is enough to scope the counts (RLS enforces access);
        // getUser() would call the Auth server on every poll and 403s once the
        // session has ended.
        const {data:{session},error:authError}=await client.auth.getSession()
        const user=session?.user
        if(!alive || authError || !user)return
        const [all,messages]=await Promise.all([
          client.from('notifications').select('id',{count:'exact',head:true}).eq('user_id',user.id).eq('read',false),
          client.from('notifications').select('body,metadata',{count:'exact'}).eq('user_id',user.id).eq('read',false).eq('type','new_message')
            .order('created_at',{ascending:false}).order('id').range(0,249),
        ])
        if(alive && !all.error && !messages.error){
          const next={messages:messages.count || 0,notifications:all.count || 0}
          // Cache only aggregate counts. Private sender/subject labels stay in memory.
          const rows = [...(messages.data || [])]
          for(let offset=250; alive && offset<next.messages; offset+=250){
            const {data,error} = await client.from('notifications').select('body,metadata')
              .eq('user_id',user.id).eq('read',false).eq('type','new_message')
              .order('created_at',{ascending:false}).order('id').range(offset,offset+249)
            if(error || !data)break
            rows.push(...data)
            if(data.length<250)break
          }
          if(!alive)return
          const threads = unreadThreads(rows)
          setCounts({...next,threads:next.messages && !threads.length ? undefined : threads})
          const key=countsKey(next)
          if(lastCounts!==null&&key!==lastCounts)countsMoved=true
          lastCounts=key
          try{sessionStorage.setItem(CACHE_KEY,JSON.stringify({user:user.id,...next}))}catch{/* optional */}
        }
      }finally{busy=false}
      if(again&&alive){again=false;return refreshCounts()}
    }
    // Debounced: badge counts always; a page refresh only when something on the
    // page may have changed. A message for a conversation shown live (it adds the
    // message in place) needs no page refresh.
    function schedule(withPage:boolean){
      if(document.visibilityState!=='visible')return
      pageRefresh=pageRefresh||withPage
      clearTimeout(timer)
      timer=setTimeout(()=>{
        if(!alive)return
        const page=pageRefresh;pageRefresh=false
        void refreshCounts().catch(()=>{})
        if(page&&refreshPage)refreshPageNow()
      },250)
    }
    function refreshPageNow(){
      countsMoved=false
      router.refresh()
      // The refreshed page may mark notifications read as it renders.
      clearTimeout(recount)
      recount=setTimeout(()=>{if(alive)void refreshCounts().catch(()=>{})},1500)
    }
    // Backup checks (interval, focus, tab shown again): counts always; the page
    // only by the rule in backupPageRefresh. Debounced, as focus and
    // visibilitychange arrive together.
    function backupCheck(source:CheckSource,hiddenMs=0){
      if(document.visibilityState!=='visible')return
      checkSource=checkSource==='focus'||source==='focus'?'focus':'interval'
      checkHidden=Math.max(checkHidden,hiddenMs)
      clearTimeout(check)
      check=setTimeout(()=>{
        const from=checkSource||source,hidden=checkHidden;checkSource=null;checkHidden=0
        void refreshCounts().catch(()=>{}).then(()=>{
          if(!alive)return
          const countsChanged=countsMoved;countsMoved=false
          if(refreshPage&&backupPageRefresh({source:from,realtimeLive,countsChanged,hiddenMs:hidden}))refreshPageNow()
        })
      },250)
    }
    const hiddenFor=()=>hiddenAt===null?0:Date.now()-hiddenAt
    const focused=()=>backupCheck('focus',hiddenFor())
    function visibility(){
      if(document.visibilityState!=='visible'){hiddenAt=hiddenAt??Date.now();return}
      const ms=hiddenFor();hiddenAt=null
      backupCheck('focus',ms)
    }
    const realtimeChange=(payload:Change)=>schedule(!isLiveThreadRow(payload.table || '',payload.new))
    const readChanged=()=>schedule(false)
    async function start(){
      const {data:{session}}=await client.auth.getSession();const user=session?.user;if(!alive || !user)return
      // Show the last known counts for this account at once (each page load
      // remounts the shell), then refresh them from the database.
      try{
        const cached=JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null')
        if(cached?.user===user.id&&Number.isFinite(cached.notifications)&&Number.isFinite(cached.messages))setCounts({messages:cached.messages,notifications:cached.notifications})
      }catch{/* optional */}
      await refreshCounts()
      if(!alive)return
      // Rejoins on its own if the channel errors, times out or is closed (e.g. an
      // expired token), so live updates don't silently fall back to polling.
      stopChannel=liveChannel(client,'web-alerts-'+user.id,channel=>{
        channel=channel.on('postgres_changes',{event:'*',schema:'public',table:'notifications',filter:'user_id=eq.'+user.id},realtimeChange)
        for(const table of ['messages','service_booking_messages']){
          channel=channel.on('postgres_changes',{event:'INSERT',schema:'public',table,filter:'receiver_id=eq.'+user.id},realtimeChange)
            .on('postgres_changes',{event:'INSERT',schema:'public',table,filter:'sender_id=eq.'+user.id},realtimeChange)
        }
        return channel
      },{refreshAuth:()=>refreshRealtimeAuth(client),onStatus:live=>{realtimeLive=live}})
      if(!alive)stopChannel()
    }
    void start().catch(()=>{})
    // Backup if realtime is unavailable; only re-counts badges while it works.
    const fallback=setInterval(()=>backupCheck('interval'),BACKUP_INTERVAL_MS)
    window.addEventListener('focus',focused);window.addEventListener('rural-read-change',readChanged);document.addEventListener('visibilitychange',visibility)
    return ()=>{alive=false;clearTimeout(timer);clearTimeout(recount);clearTimeout(check);clearInterval(fallback);window.removeEventListener('focus',focused);window.removeEventListener('rural-read-change',readChanged);document.removeEventListener('visibilitychange',visibility);stopChannel?.()}
  },[router,enabled,refreshPage])
  return counts
}
