// Connected AI assistants (Supabase OAuth grants), shared by the app's and the
// web console's Account → Connected assistants screens and the consent screen.
// UI-free: no supabase, no React.

export const CONSENT_SUMMARY = 'search Rural Connections and read your activity'

// The AI app's name as the client registered it. Dynamic client registration
// lets anyone pick a name, so keep it short and plain and say it is the name
// the app gave itself.
export function assistantName(value: unknown): string {
  const name = String(value ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60)
  return name || 'An AI assistant'
}

// Where the assistant will be sent back to, shown as a host so members can spot
// a look-alike. Only http(s) URLs are allowed as redirect targets.
export function redirectHost(value: unknown): string | null {
  try {
    const url = new URL(String(value))
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.host : null
  } catch { return null }
}


export type GrantLike = { client?: { id?: string; name?: string; uri?: string | null } | null; scopes?: string[] | null; granted_at?: string | null }

export type ConnectedAssistant = { clientId: string; name: string; website: string | null; connectedAt: string | null }

export function connectedAssistants(grants: GrantLike[] | null | undefined): ConnectedAssistant[] {
  return (grants || [])
    .filter(g => typeof g?.client?.id === 'string' && g.client.id)
    .map(g => ({
      clientId: g.client!.id!,
      name: assistantName(g.client!.name),
      website: g.client!.uri ? redirectHost(g.client!.uri) : null,
      connectedAt: g.granted_at || null,
    }))
    .sort((a, b) => String(b.connectedAt).localeCompare(String(a.connectedAt)))
}

export function connectedSince(iso: string | null): string {
  if (!iso) return 'Connected'
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? 'Connected' : 'Connected ' + date.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Pacific/Auckland' })
}

// Account → Connected assistants is a hidden beta: shown only to beta members
// and to members who already have an assistant connected (ai_connector_status).
export function showConnectedAssistants(status: unknown): boolean {
  return !!status && typeof status === 'object' && (status as { show_connected_assistants?: unknown }).show_connected_assistants === true
}

// Counts are per currently connected session. An older grant may not cover a reconnect.
type Coverage={sessions:number;property_read:number;property_suggest:number;business_read:number;business_suggest:number}
export const assistantSetup = [
 'In your AI assistant, add Rural Connections as a connector. If it asks for a server address, use the address below.',
 'Sign in to Rural Connections. Check the account and the website before allowing marketplace access.',
 'Return here and check access. Open Permissions for the inbox you want. Read and suggest start off separately. Save your choices, then check again.',
]
export const assistantExamples = [
 'Find fencing jobs in my area. This tests marketplace access without making changes.',
 'My Property · When is my tractor due for service?',
 'Property Inbox · Suggest my LPG supplier from this invoice for review.',
 'My Business · Which visits are scheduled this week?',
 'Business Inbox · Draft a rain delay message for me to review.',
]
export const connectionHelp = 'If a tool is missing, refresh the connector in your AI assistant. If you reconnect, match the new connection code and review permissions again. Only approve an assistant you recognise. Names are supplied by the assistant.'
export const connectorPath = '/functions/v1/rc-mcp'
type Status={available?:boolean;paused?:boolean}
export function connectionCheck(status:Status|null,summary:unknown,owner:string,clientId:string){
 const data=summary as {owner?:string;access?:Record<string,Coverage>}|null
 const c=data?.owner===owner&&owner ? data.access?.[clientId] : undefined
 const scopes=[
  ['property_read','Read My Property'],['property_suggest','Suggest property updates'],
  ['business_read','Read My Business summaries'],['business_suggest','Suggest business updates'],
 ] as const
 const valid=!!data?.access && !!owner && data.owner===owner
 const active=!!c && Number.isInteger(c.sessions) && c.sessions>0
 const marketplace=status?.paused||status?.available===false?'Paused':
  !valid||status?.available!==true?'Unknown':active?'On':'Reconnect'
 const rows=scopes.map(([key,label])=>{
  const count=c?.[key]
  const value=marketplace!=='On'?marketplace:
   count===undefined||!Number.isInteger(count)||count<0||count>c!.sessions?'Unknown':
   count===0?'Off':count===c!.sessions?'On':count+' of '+c!.sessions+' sessions'
  return {label,value}
 })
 const advice=marketplace==='Paused'?'Access is paused. Saved permissions do not override a pause.':
  marketplace==='Reconnect'?'No active session. Reconnect in your assistant and review permissions.':
  marketplace==='Unknown'||rows.some(r=>r.value==='Unknown')?'Could not verify access. Check your connection and try again.':
  rows.some(r=>r.value.includes('sessions'))?'Only some sessions have access. Review permissions after reconnecting.':
  rows.every(r=>r.value==='Off')?'Marketplace only. Open Permissions to allow private access.':
  'Active session found. Suggestions need your approval in the matching inbox.'
 return {rows:[{label:'Marketplace activity',value:marketplace},...rows],advice}
}

type Recent={scope:'Property'|'Business';client:string;status:string;at_time:string}
export function recentSuggestions(raw:unknown,owner:string,items:ConnectedAssistant[]){
 const data=raw as {owner:string;recent:Recent[]}|null
 if(!owner||data?.owner!==owner||!Array.isArray(data.recent))return null
 return data.recent.map(r=>{
  const name=items.find(a=>a.clientId===r.client)?.name||'Assistant'
  const day=new Date(r.at_time).toLocaleDateString('en-NZ',{day:'numeric',month:'short',year:'numeric',timeZone:'Pacific/Auckland'})
  return [name+' · '+r.client.slice(-8),r.scope,r.status,day].join(' · ')
 })
}


const tools:Record<string,string>={
 search_jobs:'Search jobs',search_listings:'Search offerings',my_activity:'Read activity',
 get_job:'View job',get_listing:'View offering',read_conversation:'Read conversation',
 read_my_property:'Read My Property',read_my_business:'Read My Business',
 propose_property_updates:'Suggest property updates',propose_business_updates:'Suggest business updates',
}
export function recentCalls(raw:unknown,owner:string,items:ConnectedAssistant[]){
 const data=raw as {owner:string;calls:{client_id?:string;tool:string;status:string;created_at:string}[]}|null
 if(!owner||data?.owner!==owner||!Array.isArray(data.calls))return null
 return data.calls.map(call=>{
  const code=call.client_id
  const assistant=items.find(a=>a.clientId===code)?.name||'Assistant'
  const action=Object.hasOwn(tools,call.tool)?tools[call.tool]:'Connector request'
  const outcome=call.status==='ok'?'Succeeded':call.status==='started'?'Started':call.status==='error'?'Failed':'Blocked'
  const date=new Date(call.created_at).toLocaleString('en-NZ',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit',timeZone:'Pacific/Auckland'})
  return [assistant,code?.slice(-8),action,outcome,date].filter(Boolean).join(' · ')
 })
}


// Verify the effective sessions independently of the saved preferences.
export async function sessionCoverage(client:unknown, owner:string, scope:'property'|'business', clients:ConnectedAssistant[]){
 const lines:Record<string,string>={}
 if(!clients.length)return lines
 try{
  const db=client as {rpc:(name:string)=>PromiseLike<{data:unknown;error?:unknown}>}
  const [summary,status]=await Promise.all([db.rpc('assistant_permission_summary'),db.rpc('ai_connector_status')])
  const data=summary.data as {owner?:string;access?:Record<string,Coverage>}|null
  if(summary.error||status.error||!owner||data?.owner!==owner)return lines
  for(const {clientId} of clients){
   const count=data.access?.[clientId]?.sessions
   const check=connectionCheck(status.data as Status,data,owner,clientId)
   const [read,suggest]=check.rows.slice(scope==='property'?1:3,scope==='property'?3:5)
   lines[clientId]=[Number.isInteger(count)?count+' current session'+(count===1?'':'s'):'No verified sessions',
    'Effective read access · '+read.value,'Effective suggestions · '+suggest.value].join(' · ')
  }
 }catch{ /* Never infer session access from a saved switch. */ }
 return lines
}
export const unverifiedCoverage='Session coverage unavailable. Check again in Connected assistants.'
export const staleConnection='This connection is no longer available. Return to Connected assistants and choose the current connection.'
