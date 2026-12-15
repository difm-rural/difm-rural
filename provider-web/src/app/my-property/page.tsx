import {AppShell} from '@/components/app-shell'
import {requireProvider} from '@/lib/auth'
import {Maintenance} from './maintenance'
import '../property-network/property-network.css'
import './maintenance.css'

export default async function MyPropertyPage(){
 const {user,profile}=await requireProvider('/my-property')
 return <AppShell providerName={profile?.full_name||'Member'}><Maintenance key={user.id} owner={user.id}/></AppShell>
}
