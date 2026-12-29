import {PublicListingDetail} from '@/components/public-listing-detail'
export const dynamic='force-dynamic'
export async function generateMetadata({params}:{params:Promise<{id:string}>}){return {title:'Offering details',alternates:{canonical:'/listings/'+(await params).id}}}
import {FROM_POST_FOLLOWUP} from '@/components/owner-handoff'
export default async function Listing({params,searchParams}:{params:Promise<{id:string}>;searchParams:Promise<{reviews?:string;back?:string;utm_campaign?:string|string[]}>}){return <PublicListingDetail back={(await searchParams).back} id={(await params).id} reviewsPage={Number((await searchParams).reviews)} fromEmail={FROM_POST_FOLLOWUP((await searchParams).utm_campaign)}/>}
