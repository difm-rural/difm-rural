'use client'

import {HOME_MODES} from '@shared/homeMode'
import {useMode} from '@/components/mode-provider'
import {useRouter} from 'next/navigation'

export function ActivityMode({history}:{history:boolean}) {
  const {mode,setMode}=useMode()
  const router=useRouter()
  return <div className="lform-actions" role="group" aria-label="Activity for">
    {HOME_MODES.map(({id,label})=><button key={id} type="button"
      aria-pressed={mode===id} className={mode===id?'lform-save':'lform-cancel'}
      onClick={()=>{
        // Keep Active/History, drop filters and Home shortcuts specific to the previous role.
        if(setMode(id,'entry')) router.replace(history?'/activity?view=history':'/activity',{scroll:false})
      }}>{label}</button>)}
  </div>
}
