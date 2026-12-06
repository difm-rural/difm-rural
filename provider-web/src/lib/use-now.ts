'use client'
import {useSyncExternalStore} from 'react'

// The current time for client components, read through useSyncExternalStore
// instead of calling Date.now() during render (react-hooks/purity). The server
// render and hydration get null, so the server HTML and the first client render
// match; the live page then gets the real time, refreshed every 15 seconds and
// whenever a component starts using it.
const REFRESH_MS=15_000
const listeners=new Set<()=>void>()
let now:number|null=null
let timer:ReturnType<typeof setInterval>|undefined

function tick(){now=Date.now();listeners.forEach(listener=>listener())}
function subscribe(listener:()=>void){
 listeners.add(listener)
 if(listeners.size===1){tick();timer=setInterval(tick,REFRESH_MS)}
 return ()=>{listeners.delete(listener);if(!listeners.size){clearInterval(timer);timer=undefined}}
}
function snapshot(){if(now===null)now=Date.now();return now}

export function useNow():number|null{
 return useSyncExternalStore(subscribe,snapshot,()=>null)
}
