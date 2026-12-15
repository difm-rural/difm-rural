'use client'
import type {ComponentProps} from 'react'
import Link from './navigation-link'
import {useMode} from './mode-provider'

// A link to a My Work page (the job search) from a page either mode can show,
// such as Saved searches & alerts. Following it switches the console to My
// Work first (this browser only, like EnsureMode), so /jobs opens on Find local
// work rather than the My Property "Your jobs" list.
export function WorkModeLink({onNavigate,...props}:ComponentProps<typeof Link>){
 const {setMode}=useMode()
 return <Link {...props} onNavigate={event=>{onNavigate?.(event);setMode('work','entry')}}/>
}
