import {AppShell} from '@/components/app-shell'
import {EnsureMode} from '@/components/ensure-mode'
import {requireProvider} from '@/lib/auth'
import {Business} from './business'
import './business.css'

export default async function BusinessPage({searchParams}:{searchParams:Promise<{job?:string;permissions?:string;connection?:string;inbox?:string}>}){
 const {job,permissions,inbox,connection}=await searchParams
 const target=connection===undefined?true:typeof connection==='string'&&connection?connection:'invalid'
 const {user,profile}=await requireProvider(permissions==='1'?'/my-business?permissions=1'+(typeof target==='string'?'&connection='+encodeURIComponent(target):''):inbox==='1'?'/my-business?inbox=1':'/my-business')
 return <AppShell providerName={profile?.full_name||'Member'}>
  <EnsureMode mode="work"/>
  <Business key={user.id} openInbox={inbox==='1'} permissions={permissions==='1'&&target} owner={user.id} job={typeof job==='string'?job:undefined}/>
 </AppShell>
}
