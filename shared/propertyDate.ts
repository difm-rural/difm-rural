export function parseDay(s:string){return new Date(s+'T00:00:00Z')}
export function displayDate(s:string,monthOnly=false){
 return parseDay(s).toLocaleDateString('en-NZ',{timeZone:'UTC',day:monthOnly?undefined:'numeric',month:monthOnly?'long':'short',year:'numeric'})
}
