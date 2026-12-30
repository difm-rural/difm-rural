import Link from 'next/link'
import {ActionForm} from '@/components/action-form'
import {pauseLabels,previousTerms,previousOfferChoice,relistHint,type Pause} from '@shared/pausedJob'
import {decidePause} from './pause-action'

export function PausedJob({id,pause}:{id:string;pause:Pause}){
 const {owner,offers}=pause
 function button(action:keyof typeof pauseLabels,bid?:string){
  const label=pauseLabels[action]
  const form=<ActionForm action={decidePause} label={label}>
   <input type="hidden" name="job" value={id}/><input type="hidden" name="revision" value={pause.revision}/>
   <input type="hidden" name="decision" value={action}/><input type="hidden" name="bid" value={bid||''}/>
  </ActionForm>
  return action==='close'||action==='accept'?<details key={action} className="activity-action">
   <summary>{label}</summary><p>{action==='close'?'Move this job to history without advertising it again?':'Book this provider on the terms above?'}</p>{form}
  </details>:<div key={action}>{form}</div>
 }
 const previous=offers.map(o=>{
  const choice=previousOfferChoice(owner,o.response)
  return <article key={o.id} className="work-offer"><h3>{owner?o.name||'Provider':'Your previous offer'}</h3>
   <p className="work-description">{previousTerms(o)}</p><p>{choice.hint}</p>
   {choice.actions.map(a=>button(a,o.id))}
  </article>
 })
 return <section className="card work-detail">
  {owner?<><div className="work-nextstep needs-action"><strong>{pause.name||'The provider'} withdrew</strong>
   <p>{pause.reason}</p><p>This job is paused. It isn’t advertised and no previous offer has been accepted.</p></div>
   {offers.length>0&&<details className="activity-action"><summary>Review previous offers ({offers.length})</summary>{previous}</details>}
   <p>{relistHint}</p><Link href={'/jobs/new?repeat='+id} className="lform-save">Review and re-list</Link>
   {pause.kept?<p>Kept paused. Come back through Activity whenever you’re ready.</p>:button('keep')}
   {button('close')}</>:previous}
 </section>
}
