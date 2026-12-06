export const HOME_MODES = [
 {id:'property',label:'My Property',heading:'What needs doing?',eyebrow:'YOUR PROPERTY · GETTING HELP',strip:'MY PROPERTY · Getting help'},
 {id:'work',label:'My Work',heading:'What can you offer?',eyebrow:'YOUR BUSINESS · OFFERING HELP',strip:'MY WORK · Offering help'},
] as const

export type HomeMode = typeof HOME_MODES[number]['id']
export const homeModeKey=(owner:string)=>'rc:home-mode:'+owner
export const homeMode=(value:unknown):HomeMode=>value==='work'?'work':'property'
export const homeRole=(mode:HomeMode)=>mode==='work'?'provider':'requester'
