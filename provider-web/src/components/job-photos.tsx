'use client'
/* eslint-disable @next/next/no-img-element -- Member photos from storage. */
import {useRef,useState} from 'react'
import {ThumbImg} from './thumb-img'

export type JobPhoto={full:string;thumbnail?:boolean}

// Job page photos: a grid of small images that open a full-size viewer (the
// same dialog as listing photos), instead of links to the raw file.
// Uploaded photos (thumbnail: true) show their 400px "_thumb" copy in the grid;
// private photos come through /job-media and are shown as they are.
export function JobPhotos({photos,title}:{photos:JobPhoto[];title:string}){
 const [index,setIndex]=useState(0),dialog=useRef<HTMLDialogElement>(null)
 if(!photos.length)return null
 const open=(i:number)=>{setIndex(i);dialog.current?.showModal()}
 return <>
  <div className="job-photo-grid">{photos.map((photo,i)=><button type="button" className="job-photo-button" key={photo.full+i} onClick={()=>open(i)} aria-label={'Open photo '+(i+1)+' of '+photos.length}>
   {photo.thumbnail?<ThumbImg src={photo.full} alt=""/>:<img src={photo.full} alt="" loading="lazy"/>}
  </button>)}</div>
  <dialog ref={dialog} className="photo-dialog"><form method="dialog"><button className="lform-cancel">Close photo</button></form>
   <img src={photos[index]?.full} alt={title+' - photo '+(index+1)}/>
   {photos.length>1&&<div className="lform-actions"><button type="button" className="lform-cancel" disabled={index===0} onClick={()=>setIndex(i=>i-1)}>Previous photo</button><span>{index+1} of {photos.length}</span><button type="button" className="lform-cancel" disabled={index===photos.length-1} onClick={()=>setIndex(i=>i+1)}>Next photo</button></div>}
  </dialog>
 </>
}
