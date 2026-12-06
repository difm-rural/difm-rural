'use client'

import {useNavigationFeedback} from './navigation-feedback'
import {ConsolePageLoading} from './console-page-loading'
import {DevelopmentBadge} from '@/components/development-badge'


import Link from '@/components/navigation-link'
import Image from 'next/image'
import {useId,useRef,useState} from 'react'
import { usePathname } from 'next/navigation'
import { Menu, X, ChevronRight, House, ListChecks, LogOut, Search, BriefcaseBusiness, Activity, Bell, UserRound, Wrench } from 'lucide-react'
import { HOME_MODES } from '@shared/homeMode'
import { useMode } from './mode-provider'
import { ModeSwitchToast } from './mode-switch-toast'
import { useWebAlerts } from './web-alerts'
import {SetupNavigation} from './setup-navigation'

// Shared navigation for requester and provider workflows.
// Every nav icon takes its item's text colour: neutral when inactive, the brand
// active style when current. Jobs/Listings carry no amber/blue here; the type
// colours stay on cards (as on the phone's tab bar).
const navigation: { href: string; label: string; icon: typeof House }[] = [
  { href: '/', label: 'Home', icon: House },
  { href: '/jobs', label: 'Jobs', icon: BriefcaseBusiness },
  { href: '/browse', label: 'Listings', icon: Search },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/property-network', label: 'My Network', icon: House },
  { href: '/listings', label: 'My listings', icon: ListChecks },
  { href: '/account', label: 'Account', icon: UserRound },
]

// The mode-aware tabs: at narrow widths (sidebar collapsed) they show the mode
// strip at the top of the page, as the app's tabs do.
const MODE_TABS = ['/jobs', '/browse', '/activity']
const MODE_ICON = { property: House, work: Wrench } as const

// activeHref: the nav item to highlight when the path alone can't tell (a listing
// page is under /listings for its owner and /browse for everyone else).
export function AppShell({ children, providerName, setupMode=false, loading=false, refreshOnAlerts=true, activeHref }: { children: React.ReactNode; providerName: string; setupMode?:boolean;loading?:boolean;refreshOnAlerts?:boolean;activeHref?:string }) {
  const pathname = usePathname()
  const feedback=useNavigationFeedback()
  const counts = useWebAlerts(!loading&&!feedback.pending,refreshOnAlerts)
  const pending=!loading?feedback.pending:null
  // /listings/<id> is anyone's listing (tester feedback: other people's lit up
  // "My listings"). Only the page knows whose it is, via activeHref; while one is
  // loading, keep the current highlight, and without activeHref read it as Listings.
  const ambiguous=(path:string)=>/^\/listings\/[^/]+$/.test(path)&&path!=='/listings/new'
  const target=pending?.href.split('?')[0]
  const displayPath=target&&!ambiguous(target)?target:pathname
  const navPath=ambiguous(displayPath)?'/browse':displayPath
  // The page's own choice (activeHref) wins unless another page is loading.
  const isActive=(href:string)=>activeHref&&(!pending||displayPath===pathname)?href===activeHref:href==='/'?navPath==='/':navPath.startsWith(href)
  const [menuPath,setMenuPath]=useState<string|null>(null)
  const menuOpen=menuPath===pathname,menuId=useId(),menuButton=useRef<HTMLButtonElement>(null)
  const primary=navigation.filter(item=>['/','/jobs','/browse','/activity','/account'].includes(item.href))
  // The frame (sidebar, active nav, page colour, …) takes the current mode's
  // palette through the --mode-* variables ModeProvider sets; see globals.css.
  // Cards keep type colours.
  const {mode}=useMode()
  const modeItem=HOME_MODES.find(item=>item.id===mode) || HOME_MODES[0],ModeIcon=MODE_ICON[modeItem.id]
  const modeLabel=<><ModeIcon size={14} aria-hidden="true"/><span>{modeItem.strip}</span></>
  return (
    <div className="app-shell">
      <aside className="sidebar" onKeyDown={e=>{if(e.key==='Escape'){setMenuPath(null);menuButton.current?.focus()}}}>
        <div className="sidebar-brand">
          <Image src="/brand/barn-badge-red.png" alt="" width={40} height={40} className="console-shed-icon" />
          <div><strong>Rural Connections</strong><span>Web console · <DevelopmentBadge/></span></div>
          <Link href="/notifications" className="sidebar-bell" aria-current={displayPath.startsWith('/notifications')?'page':undefined} aria-label={counts&&counts.notifications>0?counts.notifications+' notifications':'Notifications'}><Bell size={18}/>{counts&&counts.notifications>0&&<span className="web-badge" aria-hidden="true">{counts.notifications}</span>}</Link>
        </div>
        {!setupMode&&<p className="sidebar-mode">{modeLabel}</p>}
        <button ref={menuButton} type="button" className="mobile-menu-toggle" aria-expanded={menuOpen} aria-controls={menuId} onClick={()=>setMenuPath(menuOpen?null:pathname)}>{menuOpen?<X size={20}/>:<Menu size={20}/>}<span>{menuOpen?'Close':'Menu'}</span>{!menuOpen&&counts&&Math.max(counts.messages,counts.notifications)>0&&<span className="web-badge">{Math.max(counts.messages,counts.notifications)}</span>}</button>
        <nav id={menuId} className={'sidebar-nav'+(menuOpen?' mobile-open':'')} aria-label="Main navigation">
          <p className="nav-label">Workspace</p>
          {setupMode?<SetupNavigation items={navigation}/>:navigation.map(item => {
            const active = isActive(item.href)
            const Icon = item.icon
            return (
              <Link key={item.href} href={item.href} aria-current={active?'page':undefined} onClick={()=>setMenuPath(null)} className={active ? 'nav-item active' : 'nav-item'}>
                <Icon size={18} /><span>{item.label}</span>{active && <ChevronRight size={15} className="nav-arrow" />}
                {counts && item.href==='/activity' && counts.messages>0 && <span className="web-badge" aria-label={counts.messages+' unread messages'}>{counts.messages}</span>}
              </Link>
            )
          })}
        </nav>
        <div className={'sidebar-user'+(menuOpen?' mobile-open':'')}>
          <div className="user-avatar">{(providerName || '?').slice(0, 1).toUpperCase()}</div>
          <div><strong>{providerName || 'Member'}</strong><span>Your account</span></div>
          <a href="/auth/signout" className="sidebar-signout" aria-label="Sign out"><LogOut size={17} aria-hidden="true"/><span>Sign out</span></a>
        </div>
      </aside>
      <main className="main-content">{!setupMode&&MODE_TABS.includes(pathname)&&<p className="mode-strip">{modeLabel}</p>}<div hidden={!!pending}>{children}</div>{pending&&<ConsolePageLoading destination={pending.href} slow={feedback.slow} retry={()=>window.location.assign(pending.href)}/>}<ModeSwitchToast/></main>
      {!setupMode&&<nav className="mobile-tabbar" aria-label="Quick navigation">{primary.map(item=>{
        const active=isActive(item.href),Icon=item.icon
        const unread=item.href==='/activity'&&counts?counts.messages:0
        return <Link href={item.href} key={item.href} aria-current={active?'page':undefined} onClick={()=>setMenuPath(null)}><span className="mobile-tab-icon"><Icon size={21}/>{unread>0&&<span className="mobile-unread" aria-label={unread+' unread updates'}>{unread>99?'99+':unread}</span>}</span><span>{item.label}</span></Link>
      })}</nav>}
    </div>
  )
}
