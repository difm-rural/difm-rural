// Per open job: people recommended (latest referral per person, not dismissed)
// who haven't been invited to it yet. Drives the requester's "invite them to
// quote" next step on Home (shared/nextMove.ts). Errors count as none.
type Rows<T>={data:T[]|null;error:unknown}
type Query<T>=PromiseLike<Rows<T>>&{in:(k:string,v:string[])=>Query<T>;neq:(k:string,v:string)=>Query<T>;not:(k:string,op:string,v:null)=>Query<T>}
type Client={from:(table:string)=>{select:(cols:string)=>Query<Record<string,string|null>>}}
export async function uninvitedRecommendationCounts(client:unknown,jobIds:string[]):Promise<Map<string,number>>{
 const counts=new Map<string,number>()
 if(!jobIds.length)return counts
 const db=client as Client
 try{
  const [referrals,invites]=await Promise.all([
   db.from('referrals').select('job_id,referred_user_id').in('job_id',jobIds).not('referred_user_id','is',null).neq('status','dismissed'),
   db.from('job_invites').select('job_id,provider_id').in('job_id',jobIds),
  ])
  if(referrals.error||invites.error)return counts
  const invited=new Set((invites.data||[]).map(row=>row.job_id+':'+row.provider_id))
  const seen=new Set<string>()
  for(const row of referrals.data||[]){
   const key=row.job_id+':'+row.referred_user_id
   if(seen.has(key)||invited.has(key))continue
   seen.add(key);counts.set(row.job_id!,(counts.get(row.job_id!)||0)+1)
  }
 }catch{}
 return counts
}
