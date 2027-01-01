import {categoryArtwork} from '@shared/categoryArtwork'
import {ThumbImg} from '@/components/thumb-img'

type CardJob={id:string;category?:string|null;photos?:string[]|null}
export function JobCardThumbnail({job,managed}:{job?:CardJob;managed:boolean}){
 if(!job)return null
 const artwork=<ThumbImg src={categoryArtwork(job.category)} alt="" loading="lazy"/>
 const legacy=job.photos?.[0]?<ThumbImg src={job.photos[0]} alt="" loading="lazy" fallback={artwork}/>:artwork
 return <span className="job-card-thumbnail">{managed?
  <ThumbImg key={job.id} src={'/job-media/'+job.id} alt="" loading="lazy" fallback={legacy}/>:legacy}</span>
}
