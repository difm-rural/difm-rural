export const pipeFields = [
  {label:'Pipe material and size', hint:'e.g. 25 mm black poly, or unknown'},
  {label:'Leak and access', hint:'e.g. steady drip at a joint above ground'},
  {label:'Water isolation', hint:'e.g. can shut off, stock need water today'},
]
export const pipePhotoHint = 'Add a close-up of the leak and a wider view for access. Keep addresses, access codes and identifying landmarks out of photos and descriptions.'
export function pipeJob(title:string, description:string, service = '') {
  return pipeFields.some(({label})=>description.split('\n').some(line=>line.startsWith(label+': '))) || /\b(?:pipes?|piping|plumb\w*|leak\w*|troughs?|water\s+main|water\s+line)\b/i.test([title,description,service].join(' '))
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
  const field=pipeFields.find(({label})=>line.startsWith(label+': '))
  if(!field||seen.has(field.label))body.push(line)
  else{seen.add(field.label);answers.push(line)}
 }
 return {body:body.join('\n'),answers}
}
export function changeJobDetails(description:string,body:string){
 const {answers}=splitJobDetails(description)
 return [...(body?[body]:[]),...answers].join('\n')
}
