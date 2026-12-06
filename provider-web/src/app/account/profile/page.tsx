import Link from '@/components/navigation-link'
import { requireProvider } from '@/lib/auth'
import { AppShell } from '@/components/app-shell'
import { PRIVATE_PROFILE_COLUMNS } from '@/lib/profile-input'
import { ProfileForm, type OwnProfile } from './profile-form'
// ?return=new-listing: opened from "Add your business name" on a new listing;
// saving goes back there with the listing draft restored.
const RETURN_TO:Record<string,{href:string;label:string}>={'new-listing':{href:'/listings/new?resume=1',label:'Back to your new offering'}}
export default async function EditProfilePage({searchParams}:{searchParams:Promise<{return?:string}>}){
  const {supabase,user,profile}=await requireProvider()
  const back=RETURN_TO[(await searchParams).return || '']
  const {data,error}=await supabase.from('profiles').select(PRIVATE_PROFILE_COLUMNS).eq('id',user.id).single()
  return <AppShell providerName={profile?.full_name || 'Member'}><section className="page work-page"><Link href={back?.href || '/account'} className="card-link">{back?.label || 'Back to Account'}</Link><h1>Edit profile</h1>
    {error || !data?<p role="alert">Could not load your profile. Refresh to try again; no changes have been made.</p>:<ProfileForm profile={data as unknown as OwnProfile} userId={user.id} returnTo={back}/>}
  </section></AppShell>
}
