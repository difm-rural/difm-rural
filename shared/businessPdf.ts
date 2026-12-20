import type {Copy} from './businessDocuments'

// Frozen A4 layout for v1 snapshots. Keep this renderer for reprints when adding
// another design. All PDF source is ASCII so offsets are byte positions.
function jpeg(url:string){
 const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
 let bits=0,n=0
 const bytes:number[]=[]
 for(const c of url.split(',')[1]||''){
  if(c==='=')break
  const next=alphabet.indexOf(c)
  if(next<0)throw Error('Invalid image')
  n=(n<<6)|next
  bits+=6
  if(bits>=8){bits-=8;bytes.push((n>>bits)&255)}
 }
 const word=(i:number)=>bytes[i]*256+bytes[i+1]
 for(let i=2;i+10<bytes.length&&bytes[i]===255;){
  const size=word(i+2)
  if(size<2)break
  if([192,193,194].includes(bytes[i+1])){
   const width=word(i+7),height=word(i+5)
   if(!width||!height||bytes[i+9]!==3)break
   const hex=bytes.map(b=>b.toString(16).padStart(2,'0')).join('')+'>'
   return {width,height,hex}
  }
  i+=size+2
 }
 throw Error('Invalid JPEG logo')
}
const marks:Record<string,number>={'–':150,'—':151,'‘':145,'’':146,'“':147,'”':148,'…':133,'•':149,'€':128}
const vowels='āēīōūĀĒĪŌŪ'
function draw(line:string,size:number,y:number,bold:boolean,start=44){
 // Macron vowels use the underlying Latin glyph and a separate accent.
 let out='',x=start
 const chunks=line.normalize('NFC').split(/([āēīōūĀĒĪŌŪ])/)
 for(const part of chunks){
  if(!part)continue
  const index=vowels.indexOf(part)
  const plain=part.length===1&&index>=0?'aeiouAEIOU'[index]:part
  const codes=Array.from(plain,c=>marks[c]??c.charCodeAt(0))
  if(codes.some(c=>c>255))throw Error('Unsupported PDF character')
  const hex=codes.map(c=>c.toString(16).padStart(2,'0')).join('')
  out+='BT /'+(bold?'B':'R')+' '+size+' Tf '+x+' '+y+' Td <'+hex+'> Tj ET\n'
  if(plain!==part)out+=(x+0.08*size)+' '+(y+size*(index>=5?0.82:0.64))+' '+size*(plain==='i'||plain==='I'?0.18:0.39)+' 0.9 re f\n'
  x+=width(plain,size,bold)
 }
 return out
}
function width(text:string,size:number,bold:boolean){
 let units=0
 for(const c of text){
  units+=' ilI.,:;!|'.includes(c)?(c==='i'||c==='l')&&!bold?222:278:
   'MWmw@%'.includes(c)?900:'ABCDEFGHJKLMNOPQRSTUVWXYZ'.includes(c)?722:
   'frt()'.includes(c)?333:556
 }
 return units*size/1000
}
function wrap(text:string,size:number,max:number,bold:boolean){
 const result:string[]=[]
 let line=''
 for(const word of text.split(/\s+/)){
  if(line&&width(line+' '+word,size,bold)>max){result.push(line);line=''}
  if(line)line+=' '
  for(const c of word){
   if(width(line+c,size,bold)>max){result.push(line);line=''}
   line+=c
  }
 }
 result.push(line)
 return result
}
export function businessPdf(copy:Copy){
 if(copy.version!==1)throw Error('Unknown document version')
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','',
  ...['Helvetica','Helvetica-Bold'].map(name=>'<< /Type /Font /Subtype /Type1 /BaseFont /'+name+' /Encoding /WinAnsiEncoding >>')]
 const logo=copy.logo?jpeg(copy.logo):null
 if(logo)objects.push('<< /Type /XObject /Subtype /Image /Width '+logo.width+' /Height '+logo.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter [/ASCIIHexDecode /DCTDecode] /Length '+logo.hex.length+' >>\nstream\n'+logo.hex+'\nendstream')
 const pages:number[]=[]
 let y=0,stream=''
 function page(){
  y=774
  stream='0.08 0.29 0.26 rg 0 830 595 12 re f\n'
  if(logo){
   const scale=Math.min(96/logo.width,46/logo.height)
   stream+='q '+logo.width*scale+' 0 0 '+logo.height*scale+' 452 762 cm /Logo Do Q\n'
  }
 }
 function finish(){
  stream+='0.3 0.4 0.45 rg 44 50 506 0.6 re f\n'+draw('NZD     /     Page '+(pages.length+1),9,30,false)
  objects.push('<< /Length '+stream.length+' >>\nstream\n'+stream+'endstream')
  pages.push(objects.length+1)
  objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /R 3 0 R /B 4 0 R >> '+(logo?'/XObject << /Logo 5 0 R >>':'')+' >> /Contents '+objects.length+' 0 R >>')
 }
 page()
 copy.text.split(/\r?\n/).forEach((line,i)=>{
  const row=copy.rows[i]
  if(row){
   const size=row.total?14:11
   const labels=wrap(row.label,size,row.units?218:320,!!row.total)
   const height=labels.length*16+16
   if(y-height<70){finish();page();y=730}
   if(row.units&&(!copy.rows[i-1]?.units)){
    stream+='0.27 0.38 0.40 rg\n'+draw('ITEM',9,y,true)+draw('QTY  /  RATE',9,y,true,286)+draw('AMOUNT',9,y,true,492)
    y-=26
   }
   stream+='0.86 0.90 0.90 rg 36 '+(y+16)+' 520 0.6 re f\n'
   if(row.total)stream+='0.90 0.95 0.92 rg 36 '+(y-12)+' 520 28 re f\n'
   stream+='0.08 0.29 0.26 rg\n'
   labels.forEach((part,j)=>{stream+=draw(part,size,y-16*j,!!row.total)})
   if(row.units)stream+=draw(row.units,10,y,false,286)
   stream+=draw(row.price,size,y,!!row.total,540-width(row.price,size,!!row.total))
   y-=height
   return
  }
  const size=i===0?19:i===1?15:11
  const bold=i<2||line.startsWith('For ')
  for(const part of wrap(line,size,logo&&y>=752?370:470,bold)){
   if(y<90){finish();page();y=730}
   stream+=(bold?'0.08 0.29 0.26':'0.13 0.20 0.23')+' rg\n'+draw(part,size,y,bold)
   y-=size+6
  }
  y-=bold?10:5
 })
 finish()
 objects[1]='<< /Type /Pages /Kids ['+pages.map(id=>id+' 0 R').join(' ')+'] /Count '+pages.length+' >>'
 let pdf='%PDF-1.4\n',xref='xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'
 objects.forEach((o,i)=>{
  xref+=String(pdf.length).padStart(10,'0')+' 00000 n \n'
  pdf+=(i+1)+' 0 obj\n'+o+'\nendobj\n'
 })
 return pdf+xref+'trailer\n<< /Root 1 0 R /Size '+(objects.length+1)+' >>\nstartxref\n'+pdf.length+'\n%%EOF\n'
}
export function filename(copy:Copy){
 return copy.ref.replace(/[^a-z0-9_-]+/gi,'-')+'-'+copy.text.split('\n')[0].split(' / ').pop()?.trim()+'.pdf'
}
