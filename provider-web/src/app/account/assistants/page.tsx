import {assistantSetup,assistantExamples,connectionHelp,connectionCheck,recentSuggestions,recentCalls,connectorPath} from '@shared/connectedAssistants'
import Link from '@/components/navigation-link'
import { Bot } from 'lucide-react'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { connectedAssistants, connectedSince, CONSENT_SUMMARY } from '@/lib/oauth-consent'
import { disconnectAssistant } from './actions'

export const dynamic = 'force-dynamic'

export default async function ConnectedAssistantsPage({ searchParams }: { searchParams: Promise<{ result?: string }> }) {
  const { result } = await searchParams
  const { supabase, profile, user } = await requireProvider('/account/assistants')
  const [{ data: grants, error }, { data: status }, summary, activity] = await Promise.all([
    supabase.auth.oauth.listGrants(),
    supabase.rpc('ai_connector_status'),
    supabase.rpc('assistant_permission_summary'),
    supabase.rpc('assistant_activity',{include_recent:true}),
  ])
  const assistants = connectedAssistants(grants)
  const recent=recentSuggestions(activity.error||error?null:activity.data,user.id,assistants)
  const calls=recentCalls(activity.error||error?null:activity.data,user.id,assistants)
  const endpoint=process.env.NEXT_PUBLIC_SUPABASE_URL
  return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page">
    <Link href="/account" className="card-link">← Account</Link>
    <h1>Connected assistants</h1>
    <p>Signed in as <strong>{profile?.full_name||user.email}</strong> {profile?.full_name&&user.email}</p>
    <p className="muted">A connection lets an assistant {CONSENT_SUMMARY}. Private access starts off. Nothing is posted, booked or sent automatically.</p>
    <form action="/account/assistants" method="get">
      <button className="lform-cancel" name="result" value="checked">Check access again</button>
    </form>
    {result==='checked'&&!error&&!summary.error&&status&&<p role="status">Checked saved permissions and sessions. Try the marketplace example in your assistant to test the connection.</p>}
    <details className="card" open={!error&&!assistants.length}>
      <summary>Connect an assistant and test access</summary>
      <ol>{assistantSetup.map(step=><li key={step}>{step}</li>)}</ol>
      {endpoint&&<p style={{overflowWrap:'anywhere'}}>Connector address <code>{endpoint.replace(/\/$/,'')+connectorPath}</code></p>}
      <p>{connectionHelp}</p>
      <h2>Try asking your assistant</h2>
      <ul>{assistantExamples.map(example=><li key={example}>{example}</li>)}</ul>
    </details>
    {result === 'disconnected' && <p className="home-clear" role="status">Disconnected. That assistant can no longer reach your account.</p>}
    {result === 'error' && <p className="form-error" role="alert">Couldn’t disconnect that assistant. Refresh and try again.</p>}
    {status?.paused && <p className="form-error" role="status">Rural Connections has paused assistant access for your account. Contact us if you think this is a mistake.</p>}
    {!status?.paused&&status?.available===false&&<p role="status">Assistant access is currently unavailable for this account.</p>}
    {error ? <p role="alert">Couldn’t load your connected assistants. Refresh to try again.</p>
      : assistants.length === 0 ? <article className="card"><p>No assistants are connected.</p><p className="muted">To connect one, add Rural Connections as a connector in your AI assistant. You’ll come back here to allow it.</p></article>
      : <ul className="assistant-list">{assistants.map(a => {
        const check=connectionCheck(status,summary.error?null:summary.data,user.id,a.clientId)
        return <li className="card assistant-row" key={a.clientId}>
          <Bot size={22} aria-hidden="true" />
          <span><strong>{a.name}</strong><small>{connectedSince(a.connectedAt)}{a.website ? ' · ' + a.website : ''}</small>
           <small>Connection · {a.clientId.slice(-8)}</small>
           {check.rows.map(row=><span key={row.label} style={{display:'flex',justifyContent:'space-between',gap:12,paddingBlock:5}}>
            {row.label} <strong>{row.value}</strong></span>)}
           <small>{check.advice}</small>
           <span className="lform-actions">
            <Link className="card-link" href={'/my-property?permissions=1&connection='+encodeURIComponent(a.clientId)} aria-label={'Property permissions · '+a.name+' · '+a.clientId.slice(-8)}>Property permissions</Link>
            <Link className="card-link" href={'/my-business?permissions=1&connection='+encodeURIComponent(a.clientId)} aria-label={'Business permissions · '+a.name+' · '+a.clientId.slice(-8)}>Business permissions</Link>
           </span>
          </span>
          <details><summary>Disconnect</summary><p>End all sessions for this connection?</p><form action={disconnectAssistant}><input type="hidden" name="client_id" value={a.clientId} /><button className="lform-cancel" aria-label={'Disconnect ' + a.name}>Confirm disconnect</button></form></details>
        </li>})}</ul>}
    <details className="card">
      <summary>Recent assistant activity</summary>
      <p>Try a marketplace search from your assistant, then check access again to see the result here. Times are in New Zealand time.</p>
      {!calls?<p role="alert">Could not check activity.</p>:calls.length?
       <ul>{calls.map((line,i)=><li key={i}>{line}</li>)}</ul>:<p>No recent activity.</p>}
    </details>
    <section className="card">
      <h2>Recent suggestions</h2>
      <p>Review, edit or reject suggestions in each inbox. Only approved changes are saved.</p>
      <div className="lform-actions">
        <Link className="card-link" href="/my-property?inbox=1">Property Inbox →</Link>
        <Link className="card-link" href="/my-business?inbox=1">Business Inbox →</Link>
      </div>
      {!recent?<p role="alert">Could not check suggestion history.</p>:recent.length?
       <ul>{recent.map((line,i)=><li key={i}>{line}</li>)}</ul>:<p>No assistant suggestions yet.</p>}
    </section>
  </section></AppShell>
}
