import {formatOfferAmount,OFFER_MATERIALS_LABELS} from './offers'

export type PreviousOffer = {
 id:string; name:string|null; amount:number|null; type:string; message?:string; duration?:string;
 materials?:keyof typeof OFFER_MATERIALS_LABELS; lines?:{label:string;amount:number}[]
 response:null|'asked'|'confirmed'|'declined'
}
export type Pause = {revision:string;owner:boolean;name:string|null;reason:string|null;kept:boolean;offers:PreviousOffer[]}

export function previousTerms(offer:PreviousOffer){
 return [formatOfferAmount(offer.amount,offer.type),offer.duration,
  offer.materials && OFFER_MATERIALS_LABELS[offer.materials],
  ...(Array.isArray(offer.lines)?offer.lines.map(line=>line.label+' · '+formatOfferAmount(line.amount,offer.type)):[]),
  offer.message].filter(Boolean).join('\n')
}
export function previousOfferChoice(owner:boolean,response:PreviousOffer['response']){
 if(!owner) return response==='asked'
  ? {hint:'Can you still do this work on the same terms? You’ll arrange a new arrival time if selected.',actions:['confirm','decline'] as const}
  : {hint:response==='confirmed'?'Availability confirmed. Waiting for the requester to choose.':'You said you’re unavailable.',actions:[] as const}
 switch(response){
  case 'asked':return {hint:'Waiting for availability.',actions:[] as const}
  case 'confirmed':return {hint:'Available on the same terms. A new arrival time is needed.',actions:['accept'] as const}
  case 'declined':return {hint:'No longer available.',actions:[] as const}
  default:return {hint:'Check availability before accepting.',actions:['ask'] as const}
 }
}
export const pauseLabels={ask:'Ask if still available',confirm:'I’m still available',decline:'I’m unavailable',accept:'Accept offer',keep:'Keep paused',close:'Close job'}
export const relistHint='Review and edit a new public listing. The original stays paused until you post. Previous offers won’t carry over.'
