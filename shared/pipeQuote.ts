export const pipeFields = [
  {label:'Pipe material and size', hint:'e.g. 25 mm black poly, or unknown'},
  {label:'Approximate pipe depth', hint:'e.g. above ground, 40 cm deep, or unknown'},
  {label:'Leak and access', hint:'e.g. steady drip at a joint above ground'},
  {label:'Water isolation', hint:'e.g. can shut off, stock need water today'},
]
export const pipePhotoHint = 'Add a close-up of the leak and a wider view for access. Keep addresses, access codes and identifying landmarks out of photos and descriptions.'
type Scope = {heading:string; match:RegExp; fields:typeof pipeFields; photo:string}
const scopes: Scope[] = [
  {heading:'Pipe and leak details', match:/\b(?:pipes?|piping|plumb\w*|leak\w*|troughs?|water\s+main|water\s+line)\b/i,
    fields:pipeFields, photo:pipePhotoHint},
  {heading:'Paddock details', match:/\b(?:topping|top\s+(?:the\s+)?paddocks?|paddocks?\s+(?:mow\w*|slashing)|mow\w*\s+(?:the\s+)?paddocks?|pasture mowing)\b/i,
    fields:[
      {label:'Approximate paddock area',hint:'e.g. 3 hectares in total'},
      {label:'Number of paddocks',hint:'e.g. 2'},
      {label:'Grass and terrain',hint:'e.g. knee-high grass, rolling ground'},
    ], photo:'A wide photo can show the grass height and slope.'},
  {heading:'Driveway details', match:/\b(?:driveways?|drive\s+ways?|gravel tracks?|farm tracks?)\b/i,
    fields:[
      {label:'Driveway length and width',hint:'e.g. 80 m long, 3 m wide'},
      {label:'Driveway surface and condition',hint:'e.g. loose gravel with deep ruts'},
    ], photo:'A photo of the worst section helps show how much work is involved.'},
  {heading:'Fencing details', match:/\b(?:fences?|fencing|gates?)\b/i,
    fields:[
      {label:'Approximate fence length',hint:'e.g. 100 metres'},
      {label:'Fence or gate type',hint:'e.g. post and wire, electric, mesh'},
      {label:'Fence line terrain',hint:'e.g. steep and rocky'},
    ], photo:'A photo of the fence or gate helps show what needs repairing.'},
  {heading:'Firewood details', match:/\b(?:fire\s*wood|log splitting|split\w* logs)\b/i,
    fields:[
      {label:'Firewood quantity',hint:'e.g. two trailer loads'},
      {label:'Firewood tasks',hint:'e.g. cut, split and stack'},
    ], photo:'A photo of the pile helps show the size of the job.'},
  {heading:'Mowing details', match:/\b(?:mow\w*|lawns?|grass cutting)\b/i,
    fields:[
      {label:'Approximate mowing area',hint:'e.g. 800 square metres'},
      {label:'Slope and mower access',hint:'e.g. gentle slope, narrow gate'},
    ], photo:'A photo can show the grass height or any obstacles.'},
  {heading:'Animal care details', match:/\b(?:animals?|pets?|farm sitting|dog sitting|cat sitting|feed(?:ing)? (?:the )?(?:hens|dogs|cats|horses|stock|chickens))\b/i,
    fields:[
      {label:'Animals and numbers',hint:'e.g. 2 dogs and 6 hens'},
      {label:'Animal care routine',hint:'e.g. feeding twice daily and a short walk'},
    ], photo:'A photo of the animals can help. Keep time away and access instructions private.'},
]

const allFields = scopes.flatMap(scope=>scope.fields)

// Prefer the job itself over incidental words in the description. Retain every
// answered section through title changes so people can edit or remove it.
export function quoteScopes(title:string, description:string, service?:string|null, category?:string|null) {
  const {body,answers}=splitJobDetails(description)
  const selected=[title,service,body,category].map(text=>text && scopes.find(scope=>scope.match.test(text))).find(Boolean)
    || (category==='Water & Drainage' && !/delivery|pump|tank|septic|drain|ditch/i.test([title,service,body].join(' ')) ? scopes[0] : undefined)
  return scopes.filter(scope=>scope===selected || scope.fields.some(field=>answers.some(line=>line.startsWith(field.label+': '))))
}

export function pipeJob(title:string, description:string, service = '') {
  return scopes[0].match.test([title,description,service].join(' ')) || pipeFields.some(field=>pipeValue(description,field.label))
}

// One draft field for posting, editing, review, moderation and older clients.
// Only update the labelled line the user is editing, leaving other text intact.
export function pipeValue(description:string,label:string) {
  return description.split('\n').find(line=>line.startsWith(label+': '))?.slice(label.length+2) ?? ''
}
export function changePipeValue(description:string,label:string,value:string) {
  const lines=description.split('\n')
  const i=lines.findIndex(line=>line.startsWith(label+': '))
  const line=label+': '+value.replace(/[\r\n]+/g,' ')
  if(i>=0){
    if(value)lines[i]=line
    else lines.splice(i,1)
  }else if(value)return description ? description+'\n'+line : line
  return lines.join('\n')
}

// Keep the existing single description for drafts and publication. Only the first
// occurrence belongs to each input so older free text is never silently discarded.
export function splitJobDetails(description:string) {
 const answers:string[]=[], body:string[]=[]
 const seen=new Set<string>()
 for(const line of description.split('\n')){
  const field=allFields.find(({label})=>line.startsWith(label+': '))
  if(!field||seen.has(field.label))body.push(line)
  else{seen.add(field.label);answers.push(line)}
 }
 return {body:body.join('\n'),answers}
}
export function changeJobDetails(description:string,body:string){
 const {answers}=splitJobDetails(description)
 return [...(body?[body]:[]),...answers].join('\n')
}
