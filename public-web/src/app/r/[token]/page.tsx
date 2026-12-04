import Link from 'next/link'
import {publicClient} from '@/lib/public-client'
import {MarketplaceShell} from '@/components/marketplace-shell'
import {referralAppUrl} from '@shared/referrals'
// A recommendation link someone shared ("Know someone?", Referrals Phase 1).
// Shows only the job title and general area; the recommendation is claimed
// when the link is opened in the app while signed in.
export const dynamic='force-dynamic'
export const metadata={title:'You were recommended for a job',robots:{index:false,follow:false}}
const TOKEN=/^[A-Za-z0-9_-]{16,64}$/
export default async function ReferralLink({params}:{params:Promise<{token:string}>}){
 const {token}=await params
 const {data}=TOKEN.test(token)?await publicClient().rpc('referral_invite_preview',{p_token:token}):{data:null}
 const job=Array.isArray(data)?data[0]:null
 if(!job)return <MarketplaceShell><h1>This job is no longer open</h1><p>The job may have been filled or closed. You can still look for other local work.</p><div className="public-actions"><Link className="button primary" href="/jobs">Browse open jobs</Link></div></MarketplaceShell>
 return <MarketplaceShell>
  <p className="eyebrow">Recommended for you</p>
  <h1>{job.referrer_first_name} thought of you for a job</h1>
  <article className="public-panel"><h2>{job.title}</h2><p>Near {job.area}</p></article>
  <section className="public-panel public-handoff"><h2>See the job in the Rural Connections app</h2>
   <p>Open this link in the app and sign in (or create an account with your email) so {job.referrer_first_name}&apos;s recommendation reaches the person who posted the job.</p>
   <div className="public-actions"><a className="button primary" href={referralAppUrl(token)}>Open in the app</a><Link className="button secondary" href={'/jobs/'+job.job_id}>See the job details</Link></div>
  </section>
 </MarketplaceShell>
}
