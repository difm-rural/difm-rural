'use client'

import dynamic from 'next/dynamic'
import type {LocationMapProps} from './location-map'

// The map is client-only: no server render, Google Maps loads in the browser.
// While it loads, a plain 180px placeholder keeps the card from jumping.
const LocationMapClient = dynamic(() => import('./location-map').then(m => m.LocationMap), {
  ssr: false,
  // Neutral, not the map's green: an empty green box read as a broken map.
  loading: () => <div className="location-map-frame location-map-loading" role="status" style={{height: 180,display:'grid',placeItems:'center'}}>Loading map…</div>,
})

export function LocationMap(props: LocationMapProps) {
  if (!props.location) return <>{props.fallback ?? null}</>
  return <LocationMapClient {...props}/>
}
