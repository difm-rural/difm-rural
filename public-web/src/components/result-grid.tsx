'use client'
import {useEffect,type ReactNode} from 'react'

export function ResultGrid({context,children}:{context:string;children:ReactNode}){
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      try{
        const raw=sessionStorage.getItem('rc.last-result')
        if(!raw)return
        sessionStorage.removeItem('rc.last-result')
        const saved=JSON.parse(raw)
        if(saved.context!==context||Date.now()-saved.time>1800000)return
        const link=document.getElementById(saved.id)
        if(!link?.matches('a.guest-card'))return
        window.scrollTo({top:saved.y,behavior:'instant'})
        link.focus({preventScroll:true})
        const rect=link.getBoundingClientRect()
        if(rect.bottom<0||rect.top>innerHeight-100)link.scrollIntoView({block:'center'})
      }catch{ /* The fragment still anchors the result when storage is blocked. */ }
    })
    return ()=>cancelAnimationFrame(frame)
  },[context])
  return <div className="service-grid public-grid" onClickCapture={event=>{
    const link=(event.target as Element).closest('a.guest-card')
    if(!link||event.metaKey||event.ctrlKey||event.shiftKey)return
    try{sessionStorage.setItem('rc.last-result',JSON.stringify({id:link.id,time:Date.now(),context,y:scrollY}))}catch{}
  }}>{children}</div>
}
