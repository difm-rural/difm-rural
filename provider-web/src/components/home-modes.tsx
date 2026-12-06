'use client'

import {useState,useSyncExternalStore,type CSSProperties,type ReactNode} from 'react'
import {House,Wrench} from 'lucide-react'
import {HOME_MODES,homeMode,homeModeKey,type HomeMode} from '@shared/homeMode'
import {MODE_THEMES} from '@shared/modeThemes'

// Each mode is a tile with an icon and a one-line description, so the choice
// reads as two options rather than a label beside a button. House = My
// Property, wrench = My Work, as on the phone.
const MODE_DETAIL={property:{Icon:House,hint:'Jobs you need done'},work:{Icon:Wrench,hint:'Work you do for others'}} as const

// Each tile wears its own mode's palette (shared/modeThemes.js), as on the
// phone: selected = primary + onPrimary, unselected = tint + ink. The variables
// are set here, inside the toggle only; the rest of the console stays brand green.
function modeVars(id:HomeMode):CSSProperties{
 const theme=MODE_THEMES[id]
 return {'--mode-primary':theme.primary,'--mode-on-primary':theme.onPrimary,'--mode-tint':theme.tint,'--mode-tint-border':theme.tintBorder,'--mode-ink':theme.ink} as CSSProperties
}

// The saved mode lives in localStorage. useSyncExternalStore reads it without
// setting state in an effect: the server render (and hydration) shows Property,
// then the client shows the saved mode. `storage` events keep other tabs in step.
const listeners=new Set<()=>void>()
function subscribe(listener:()=>void){
 listeners.add(listener);window.addEventListener('storage',listener)
 return ()=>{listeners.delete(listener);window.removeEventListener('storage',listener)}
}
function savedMode(owner:string){
 try{return localStorage.getItem(homeModeKey(owner))}catch{return null}
}

// `attention` = items needing action in each mode. Home remembers the last mode,
// so the other mode's count is the only hint that something is waiting there.
export function HomeModes({owner,property,work,refresh,attention}:{owner:string;property:ReactNode;work:ReactNode;refresh:ReactNode;attention?:Partial<Record<HomeMode,number>>}){
 const stored=useSyncExternalStore(subscribe,()=>savedMode(owner),()=>null)
 // The tile just chosen, for this viewer; it also keeps Home switchable with storage disabled.
 const [picked,setPicked]=useState<{owner:string;mode:HomeMode}|null>(null)
 const mode=picked?.owner===owner?picked.mode:homeMode(stored)
 function choose(value:HomeMode){
  setPicked({owner,mode:value})
  try{localStorage.setItem(homeModeKey(owner),value)}catch{/* Home remains usable with storage disabled. */}
  listeners.forEach(listener=>listener())
 }
 return <>
  <div className="home-mode-row">
   <div className="home-mode-toggle" role="group" aria-label="Home mode">
    {HOME_MODES.map(item=>{const count=attention?.[item.id]||0;const {Icon,hint}=MODE_DETAIL[item.id];return <button key={item.id} type="button" style={modeVars(item.id)} aria-pressed={mode===item.id} onClick={()=>choose(item.id)} aria-label={item.label+' – '+hint+(count?', '+count+(count===1?' item needs':' items need')+' your attention':'')}>
     <Icon size={20} aria-hidden="true" className="home-mode-icon"/>
     <span className="home-mode-text"><span className="home-mode-label">{item.label}{count>0&&<span className="home-mode-count" aria-hidden="true">{count}</span>}</span><span className="home-mode-hint">{hint}</span></span>
    </button>})}
   </div>
   {refresh}
  </div>
  <div hidden={mode!=='property'}>{property}</div>
  <div hidden={mode!=='work'}>{work}</div>
 </>
}
