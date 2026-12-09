import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {mapGeometryKey} from '../provider-web/src/lib/map-geometry.ts'
import {liveChannel} from '../provider-web/src/lib/realtime.ts'

// The web map used to be rebuilt on every page refresh (every ~15s): the page
// hands in new location objects each render. It now redraws only when the
// geometry key changes, and keeps one Google map per frame element.
const area=(over={})=>({mode:'area',lat:-41.27,lng:173.28,radiusM:4000,label:'Brightwater',polygon:null,areaQuery:'Brightwater',...over})
const centre=(lat=-41.27,lng=173.28)=>({latitude:lat,longitude:lng})

test('the same location (new objects) gives the same geometry key',()=>{
 assert.equal(mapGeometryKey(area(),centre(),'job'),mapGeometryKey(area(),centre(),'job'))
 const shape=()=>[centre(-41.1,173.1),centre(-41.2,173.2),centre(-41.3,173.1)]
 assert.equal(mapGeometryKey(area({polygon:shape()}),null,'job'),mapGeometryKey(area({polygon:shape()}),null,'job'))
})
test('a moved centre, radius, polygon, mode or kind gives a new key',()=>{
 const base=mapGeometryKey(area(),centre(),'job')
 assert.notEqual(mapGeometryKey(area(),centre(-41.28,173.28),'job'),base,'moved centre')
 assert.notEqual(mapGeometryKey(area({radiusM:5000}),centre(),'job'),base,'radius')
 assert.notEqual(mapGeometryKey(area({polygon:[centre(),centre(-41.3,173.3),centre(-41.2,173.4)]}),centre(),'job'),base,'polygon')
 assert.notEqual(mapGeometryKey(area(),centre(),'listing'),base,'kind')
 assert.notEqual(mapGeometryKey({mode:'exact',lat:-41.27,lng:173.28,label:'Brightwater',polygon:null},centre(),'job'),base,'mode')
 assert.equal(mapGeometryKey(null,null,'job'),'')
})
test('location-map keeps its Google map and redraws only on a new geometry key',async()=>{
 const source=(await readFile(new URL('../provider-web/src/components/location-map.tsx',import.meta.url),'utf8')).replace(/\r\n/g,'\n')
 assert.match(source,/\}, \[maps, geometry\]\)/,'the draw effect depends on the key, not on location/polygon objects')
 assert.match(source,/if \(view\.current\?\.element !== element\.current\) \{\n\s+view\.current = \{element: element\.current, map: new maps\.Map\(/,'a new Map only for a new element')
 assert.equal(source.split('new maps.Map(').length,2,'one place creates a map')
})
test('liveChannel reports when realtime is subscribed and when it drops',()=>{
 const statuses=[];let cb
 const channel={on(){return channel},subscribe(fn){cb=fn;return channel}}
 const stop=liveChannel({channel:()=>channel,removeChannel(){}},'web-alerts-u',ch=>ch,{watchVisibility:false,uniqueId:()=>'x',setTimer:()=>0,clearTimer(){},onStatus:s=>statuses.push(s)})
 cb('SUBSCRIBED');cb('CHANNEL_ERROR')
 assert.deepEqual(statuses,[true,false])
 stop();assert.equal(statuses.at(-1),false)
})
