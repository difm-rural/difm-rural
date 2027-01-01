import Link from '@/components/navigation-link'
import {ThumbImg} from '@/components/thumb-img'
import {categoryArtwork} from '@shared/categoryArtwork'
import type {listingPreview,offerPreview} from '@shared/workDraftCard'
import styles from './work-draft-card.module.css'

type Preview=ReturnType<typeof listingPreview>|ReturnType<typeof offerPreview>
export function WorkDraftCard({card,href,onDiscard}:{card:Preview;href:string;onDiscard:()=>void}){
 const photo='cover' in card?card.cover:card.photos?.[0]
 const fallback=<img src={categoryArtwork(card.category)} alt=""/>
 const legacy=photo?<ThumbImg src={photo} alt="" fallback={fallback}/>:fallback
 const content=<>
  <div className={styles.media}>{'jobId' in card&&process.env.NEXT_PUBLIC_JOB_PRIMARY_MEDIA!=='false'
    ? <ThumbImg key={card.jobId} src={'/job-media/'+card.jobId} alt="" loading="lazy" fallback={legacy}/>
    : legacy}</div>
  <div className={styles.details}>
   <div><span className="badge paused">Draft</span> {card.kindLabel}</div>
   <strong>{card.title}</strong>
   {card.location_area&&<span>{card.location_area}</span>}
   <b>{card.priceLabel}</b>
   {!card.closed&&<span>Only you · Edit draft →</span>}
  </div>
 </>
 return <div>
  {card.closed?<div className={styles.card}>{content}</div>:
    <Link prefetch={false} className={styles.card} href={href}>{content}</Link>}
  <button type="button" className="lform-cancel" aria-label={'Discard draft '+card.title} onClick={onDiscard}>Discard draft</button>
 </div>
}
