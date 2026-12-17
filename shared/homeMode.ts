export const HOME_MODES = [
 {id:'property',label:'My Property',heading:'What needs doing?',eyebrow:'YOUR PROPERTY · GETTING HELP',strip:'MY PROPERTY · Getting help'},
 {id:'work',label:'My Work',heading:'Find work or offer something locally',eyebrow:'JOBS & OFFERINGS',strip:'MY WORK · Offering help'},
] as const

export type HomeMode = typeof HOME_MODES[number]['id']
export const homeModeKey=(owner:string)=>'rc:home-mode:'+owner
export const homeMode=(value:unknown):HomeMode=>value==='work'?'work':'property'
export const homeRole=(mode:HomeMode)=>mode==='work'?'provider':'requester'

export const workspaceHint = 'Switch between looking after your property and offering help locally.'

export function seasonalForMode(campaign:{primary_action:string;audience?:string}, mode:HomeMode){
 if(campaign.audience && campaign.audience!=='both' && campaign.audience!==homeRole(mode))return false
 switch(campaign.primary_action){
  case 'post_job':
  case 'browse_services': return mode==='property'
  case 'manage_profile': return mode==='work'
  case 'none': return true
  default: return false
 }
}
