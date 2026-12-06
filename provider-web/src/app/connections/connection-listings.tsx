import Link from '@/components/navigation-link'
import {requireProvider} from '@/lib/auth'
import {ListingCard} from '../listings/listing-card'
import {formatRate,LISTING_KINDS} from '@shared/listingPricing'
export async function ConnectionListings({providerId}:{providerId:string}){
 const {supabase}=await requireProvider(),{data:rows,error}=await supabase.from('services_public').select('id,title,category,kind,photos,rate,pricing_type,unit_label,min_charge,website_url,card_headline,card_supporting_text,card_style').eq('provider_id',providerId).eq('is_active',true).is('closed_at',null).order('created_at',{ascending:false}).limit(6)
 return <section><h2>Latest offerings</h2>{error?<p role="alert">Could not load offerings. Refresh to try again.</p>:!rows?.length?<p className="muted">This person isn&apos;t offering anything right now.</p>:<><div className="work-grid">{rows.map(r=><Link href={'/browse/'+r.id} key={r.id}><ListingCard data={{title:r.title,category:r.category,photoUrl:r.photos?.[0],priceLabel:formatRate(r.pricing_type,r.rate,r.unit_label,r.min_charge,r.website_url),kindLabel:LISTING_KINDS.find(k=>k.id===r.kind)?.label,cardHeadline:r.card_headline,cardSupporting:r.card_supporting_text,cardStyle:r.card_style}}/></Link>)}</div><p><Link href={'/people/'+providerId} className="card-link">View full profile & all offerings →</Link></p></>}</section>
}
