'use client'
import {useCallback,useSyncExternalStore} from 'react'

// A preview URL for a local file (URL.createObjectURL), shared by everything
// showing that file and revoked once nothing does. Read through
// useSyncExternalStore instead of setting state in an effect
// (react-hooks/set-state-in-effect). The revoke waits a tick so React's
// development double-mount (unsubscribe, then subscribe again) keeps the URL.
type Entry={url:string;users:number;timer?:ReturnType<typeof setTimeout>}
const entries=new Map<Blob,Entry>()

function entry(file:Blob){
 let found=entries.get(file)
 if(!found){found={url:URL.createObjectURL(file),users:0};entries.set(file,found)}
 return found
}

export function useObjectUrl(file:Blob|null|undefined):string{
 const subscribe=useCallback(()=>{
  if(!file)return ()=>{}
  const current=entry(file)
  current.users++;clearTimeout(current.timer)
  return ()=>{
   current.users--
   if(!current.users)current.timer=setTimeout(()=>{
    if(current.users)return
    URL.revokeObjectURL(current.url);entries.delete(file)
   },0)
  }
 },[file])
 return useSyncExternalStore(subscribe,()=>file?entry(file).url:'',()=>'')
}
