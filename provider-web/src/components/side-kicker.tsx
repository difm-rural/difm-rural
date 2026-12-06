import { Briefcase, Tag } from 'lucide-react'

// The market-side kicker for provider-web, mirroring the app's SideHeader on
// the Jobs/Listings tabs: caps label with its side icon (briefcase = jobs,
// tag = listings), in neutral grey (see .work-kicker in globals.css). Type
// colours stay on cards. Used by the Jobs/Browse headers, the job/listing
// create & edit forms, and the job/listing/booking detail pages.
export function SideKicker({ side, label }: { side: 'job' | 'listing'; label: string }) {
  const Icon = side === 'job' ? Briefcase : Tag
  return (
    <p className={`work-kicker ${side}`}>
      <Icon size={14} />
      {label}
    </p>
  )
}
