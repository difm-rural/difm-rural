import {consoleLink} from '@/lib/console-link'

// Shown at the top of a public job / listing page when it was opened from the
// "morning-after" tips email (utm_campaign=post_followup), so the person who
// posted it lands on something useful for them. The public site doesn't know
// who's visiting, so it offers sign-in links rather than assuming ownership.
export const FROM_POST_FOLLOWUP=(campaign:unknown)=>(Array.isArray(campaign)?campaign[0]:campaign)==='post_followup'

export function OwnerHandoff({kind,id}:{kind:'job'|'listing';id:string}){
 const manage=kind==='job'?'/jobs/'+id:'/browse/'+id
 const edit=kind==='job'?'/jobs/'+id+'/edit':'/listings/'+id+'/edit'
 return <section className="public-panel public-handoff owner-handoff" aria-label={kind==='job'?'Your job':'Your offering'}>
  <h2>{kind==='job'?'Posted this job?':'Is this your offering?'}</h2>
  <p>This is how it looks to everyone. Sign in to {kind==='job'?'see offers and questions':'see enquiries and bookings'}, or to edit it. You can also open it in the Rural Connections app.</p>
  <div className="public-actions"><a className="button primary" href={consoleLink(manage)}>{kind==='job'?'Manage your job':'Manage your offering'}</a><a className="button secondary" href={consoleLink(edit)}>Edit</a></div>
 </section>
}
