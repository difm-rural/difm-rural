'use client'
/* eslint-disable @next/next/no-img-element -- Member photos from storage. */
import { useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from 'react'
import { thumbUrl } from '@shared/photos'

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { src: string; fallback?: ReactNode }

// A card / list photo: loads only the small "_thumb" copy of an uploaded photo.
// If it fails (e.g. no thumbnail yet) it shows `fallback` (default: nothing),
// never the full 1600px photo. Detail pages and galleries use a plain <img>
// with the full photo instead.
export function ThumbImg({ src, ...props }: Props) {
  // Keyed by src so a different photo starts again.
  return <ThumbImgFor key={src} src={src} {...props} />
}

function ThumbImgFor({ src, onError, fallback = null, ...props }: Props) {
  const [failed, setFailed] = useState(false)
  const ref = useRef<HTMLImageElement>(null)
  // A server-rendered image can fail before React hydrates and attaches
  // onError, so that error is never seen: check once after mount.
  useEffect(() => {
    const img = ref.current
    if (img?.complete && img.naturalWidth === 0) setFailed(true)
  }, [src])
  if (failed) return <>{fallback}</>
  return <img {...props} ref={ref} src={thumbUrl(src)} onError={event => {
    setFailed(true)
    onError?.(event)
  }} />
}
