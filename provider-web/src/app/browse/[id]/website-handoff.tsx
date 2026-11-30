'use client'
import {websiteDomain,websiteLinkWithUtm,WEBSITE_PAYMENT_NOTE} from '@shared/listingWebsite'
import {recordWebsiteClick} from './website-actions'

// A listing that books and takes payment on the provider's own website.
// A plain link (opens in a new tab, so no pop-up blocking); the click is
// recorded alongside, without waiting. Messaging stays available below.
export function WebsiteHandoff({serviceId,url,ownerFirst}:{serviceId:string;url:string;ownerFirst?:string}){
 const domain=websiteDomain(url)
 return <section className="card listing-website-handoff" aria-label="Book on the provider's website">
  <h2>Book and pay on {domain}</h2>
  <a className="lform-save" href={websiteLinkWithUtm(url,serviceId,'web')} target="_blank" rel="noopener noreferrer nofollow"
   onClick={()=>{void recordWebsiteClick(serviceId).catch(()=>{})}}>Book on {domain}</a>
  <p className="muted">{WEBSITE_PAYMENT_NOTE}</p>
  <p className="muted"><a className="card-link" href="#enquiry">Or message {ownerFirst||'the provider'} on Rural Connections</a></p>
 </section>
}
