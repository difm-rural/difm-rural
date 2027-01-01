import {readableRate} from '@shared/findLocalHelp'
import {websitePriceLabel} from '@shared/listingWebsite'
import {formatMoney as nzMoney} from '@shared/formatting'
/* eslint-disable @next/next/no-img-element -- Member photos and local category artwork. */
import Link from 'next/link'
import {MapPin, ArrowUpRight} from 'lucide-react'
import {listingAvailability} from '@shared/listingAvailability'
import { LISTING_KINDS} from '@shared/listingPricing'
import type {PublicRow} from '@/lib/marketplace'
import {categoryArtwork} from '@shared/categoryArtwork'
import {ThumbImg} from '@/components/thumb-img'
export function GuestCard({row,kind,back}:{row:PublicRow;back?:string;kind:'jobs'|'listings'}){
  const listing=kind==='listings'
  const price=listing?(row.website_url?websitePriceLabel(row.website_url):row.pricing_type==='quote_required'?'Quote required':row.rate==null?'Ask for pricing':readableRate(row.pricing_type || '',row.rate,row.unit_label,row.min_charge))
    :row.price_type==='fixed'&&row.price!=null?""+nzMoney(row.price):'Open to offers'
  const art=<img src={categoryArtwork(row.category)} alt=""/>
  const fallback=row.photos?.[0]?<ThumbImg src={row.photos[0]} alt="" fallback={art}/>:art
  return <Link id={'result-'+row.id} href={'/'+kind+'/'+row.id+(back===undefined?'':'?back='+encodeURIComponent(back))} className="guest-card">
    <div className="guest-card-image">{!listing&&process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA!=='false'
      ? <ThumbImg key={row.id} src={'/job-media/'+row.id} loading="lazy" alt="" fallback={fallback}/>
      : fallback}<span>{listing?LISTING_KINDS.find(k=>k.id===row.kind)?.label || 'Offering':'Open job'}</span></div>
    <div className="guest-card-body"><p className="guest-card-category">{row.category || 'Rural community'}</p><h3 title={row.title}>{row.title}</h3><p className="guest-card-description">{row.description}</p><p className="guest-card-location"><MapPin size={14} aria-hidden="true"/><span className="guest-card-place">{(listing?row.location_name:row.location_area) || 'Location to be arranged'}{row.distance!=null?' · About '+row.distance.toFixed(1)+' km'+(row.distanceApproximate?' · town area':''):''}</span></p>{listing && listingAvailability(row).card.map(line => <p key={line}><strong>{line}</strong></p>)}<div className="guest-card-bottom"><strong>{price}</strong><ArrowUpRight size={18} aria-hidden="true"/></div></div>
  </Link>
}
