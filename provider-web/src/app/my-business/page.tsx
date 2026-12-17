import {AppShell} from '@/components/app-shell'
import {EnsureMode} from '@/components/ensure-mode'
import {requireProvider} from '@/lib/auth'
import {Business} from './business'
import './business.css'

export default async function BusinessPage(){
 const {user,profile}=await requireProvider('/my-business')
 return <AppShell providerName={profile?.full_name||'Member'}>
  <EnsureMode mode="work"/>
  <Business key={user.id} owner={user.id}/>
 </AppShell>
}
