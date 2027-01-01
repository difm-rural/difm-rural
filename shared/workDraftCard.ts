import type {ListingSummary} from './listingDraft'
import type {OfferSummary} from './offerDraft'
import {LISTING_KINDS} from './listingPricing'
import {readableRate} from './findLocalHelp'

export function listingPreview(row:ListingSummary){
 const priceLabel=row.handoff==='true'?'See website':row.pricing==='quote_required'?'Quote required':
  row.pricing&&row.rate?.trim()&&Number.isFinite(Number(row.rate))?
    readableRate(row.pricing,row.rate,row.unit,row.minimum):'Price to set'
 return {title:row.title?.trim()||'Untitled offering',category:row.category||'',
  kindLabel:LISTING_KINDS.find(k=>k.id===row.kind)?.label||'Offering',
  cover:row.cover?.startsWith('/9j/')?'data:image/jpeg;base64,'+row.cover:null,
  location_area:row.area,priceLabel,closed:false}
}

// The Jobs list only needs public job details and the draft timestamp.
export function offerPreview(row:OfferSummary){
 return {jobId:row.job_id,title:row.title,category:row.category||'',kindLabel:row.category||'Offer',
  photos:row.photos,location_area:row.location_area,closed:!row.open,
  priceLabel:row.open?'Saved '+new Date(row.updated_at).toLocaleDateString('en-NZ'):'No longer accepting offers'}
}
