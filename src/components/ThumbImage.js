import React, { useState } from 'react'
import { Image } from 'react-native'
import { thumbUrl } from '../../shared/photos'

// A card / list photo: loads only the small "_thumb" copy of an uploaded photo.
// If it fails (e.g. no thumbnail yet) it shows `fallback` (default: nothing),
// never the full 1600px photo. Detail screens and galleries use a plain
// <Image> with the full photo instead.
export default function ThumbImage({ uri, ...props }) {
  // Keyed by uri so a different photo starts again.
  return <ThumbImageFor key={uri} uri={uri} {...props} />
}

function ThumbImageFor({ uri, onError, fallback = null, ...props }) {
  const [failed, setFailed] = useState(false)
  const src = thumbUrl(uri)
  if (!src || failed) return fallback
  return (
    <Image
      {...props}
      source={{ uri: src }}
      onError={event => {
        setFailed(true)
        onError?.(event)
      }}
    />
  )
}
