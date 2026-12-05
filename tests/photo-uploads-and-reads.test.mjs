// Photo uploads (1600px + 400px thumbnail, a year of cache, never overwrite),
// thumbnail-only cards, explicit columns on job/bid/booking reads, and the
// cached property network prompt reads.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync, statSync} from 'node:fs'
import {createRequire} from 'node:module'
import vm from 'node:vm'
import {PHOTO_UPLOAD_OPTIONS} from '../shared/photos.ts'
import * as network from '../shared/propertyNetwork.ts'
const require = createRequire(import.meta.url)
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const files = dir => readdirSync(new URL('../' + dir, import.meta.url)).flatMap(name => {
  const path = dir + '/' + name
  if (['node_modules', '.next'].includes(name)) return []
  return statSync(new URL('../' + path, import.meta.url)).isDirectory() ? files(path) : /\.(js|ts|tsx)$/.test(name) && !/\.test\./.test(name) ? [path] : []
})
const clientFiles = ['src', 'provider-web/src', 'public-web/src', 'admin-web/src', 'shared'].flatMap(files)

test('every listing, job and chat photo upload goes through uploadPhoto', () => {
  const direct = clientFiles.filter(f => !/photoThumbs\.js$|photo-thumbs\.ts$/.test(f))
    .filter(f => /from\(\s*['"](service|job)-photos['"]\s*\)\s*\.upload\(/.test(read(f)))
  assert.deepEqual(direct, [])
  for (const f of ['src/lib/jobPhotos.js', 'src/screens/CreateServiceScreen.js', 'src/screens/ChatScreen.js'])
    assert.match(read(f), /await uploadPhoto\(supabase, '(job|service)-photos', path, /, f)
  for (const f of ['provider-web/src/app/jobs/new/job-form.tsx', 'provider-web/src/app/listings/listing-form.tsx', 'provider-web/src/components/conversation/conversation.tsx'])
    assert.match(read(f), /uploadPhoto\((client|supabase|createClient\(\)),\s*'(job|service)-photos'/, f)
})

test('app: 1600px + 400px JPEGs, thumbnail first, both cached a year; a failed photo leaves nothing behind', async () => {
  const code = require('@babel/core').transformSync(read('src/lib/photoThumbs.js'), {configFile: false, babelrc: false, plugins: ['@babel/plugin-transform-modules-commonjs']}).code
  const encodes = [], uploads = [], removed = []
  const manipulateAsync = async (uri, actions, options) => {
    if (!options) return {width: 4000, height: 3000} // size probe
    encodes.push(JSON.parse(JSON.stringify({actions, options})))
    return {base64: 'AAAA'}
  }
  let failFull = false
  const supabase = {storage: {from: bucket => ({
    upload: async (path, _data, options) => { uploads.push([bucket, path, {...options}]); return {error: failFull && !path.includes('_thumb') ? new Error('full failed') : null} },
    remove: async paths => { removed.push(...paths) },
    getPublicUrl: path => ({data: {publicUrl: 'https://store/' + bucket + '/' + path}}),
  })}}
  const module = {exports: {}}
  vm.runInNewContext(code, {exports: module.exports, Uint8Array, require: name => {
    if (name === 'expo-image-manipulator') return {manipulateAsync, SaveFormat: {JPEG: 'jpeg'}}
    if (name === '../../shared/photos') return require('../shared/photos.ts')
    throw Error(name)
  }})
  const {uploadPhoto} = module.exports
  assert.equal((await uploadPhoto(supabase, 'job-photos', 'u/j/1_0.jpg', {uri: 'file://a.heic'})).publicUrl, 'https://store/job-photos/u/j/1_0.jpg')
  assert.deepEqual(encodes.map(e => [e.actions, e.options.compress, e.options.format]), [
    [[{resize: {width: 1600}}], 0.8, 'jpeg'], [[{resize: {width: 400}}], 0.8, 'jpeg']], 'size read first, never enlarged')
  const options = {...PHOTO_UPLOAD_OPTIONS}
  assert.deepEqual(uploads, [['job-photos', 'u/j/1_0_thumb.jpg', options], ['job-photos', 'u/j/1_0.jpg', options]])
  assert.equal(options.upsert, false); assert.equal(options.cacheControl, '31536000')
  failFull = true
  assert.ok((await uploadPhoto(supabase, 'job-photos', 'u/j/2_0.jpg', {uri: 'x', width: 300, height: 200})).error)
  assert.deepEqual(removed, ['u/j/2_0_thumb.jpg'])
  assert.ok((await uploadPhoto(supabase, 'job-photos', 'u/j/3.png', {uri: 'x'})).error, 'only .jpg paths')
})

test('cards show only the thumbnail: no fallback to the full photo', () => {
  for (const f of ['src/components/ThumbImage.js', 'provider-web/src/components/thumb-img.tsx', 'public-web/src/components/thumb-img.tsx']) {
    const source = read(f)
    assert.doesNotMatch(source, /fallbackImageSrc/, f)
    assert.match(source, /if \((!src \|\| )?failed\) return (fallback|<>\{fallback\}<\/>)/, f)
  }
  assert.equal(read('provider-web/src/components/thumb-img.tsx'), read('public-web/src/components/thumb-img.tsx'))
})

test('no select("*") on bookings, bids, jobs or jobs_public; lists are capped', () => {
  const star = /from\(\s*['"](bookings|bids|jobs|jobs_public)['"]\s*\)\s*\.select\(\s*['"`]\s*\*/
  assert.deepEqual(clientFiles.filter(f => star.test(read(f))), [])
  assert.match(read('src/screens/tabs/JobsTabScreen.js'), /\.select\(JOB_PUBLIC_LIST_COLUMNS\)[\s\S]{0,200}\.order\('created_at', \{ ascending: false \}\)\.limit\(LIST_LIMIT\)/)
  assert.match(read('src/screens/JobDetailScreen.js'), /from\('jobs_public'\)\.select\(JOB_PUBLIC_COLUMNS\)/)
})

test('property network prompt: 7 reads once, then cached; a change clears it', async () => {
  const reads = []
  const query = table => {
    const q = {select: () => q, eq: () => q, order: () => q, in: () => q, range: () => q, upsert: async () => ({error: null}),
      then: (ok, fail) => { reads.push(table); return Promise.resolve({data: [], error: null}).then(ok, fail) }}
    return q
  }
  const client = {from: query}
  globalThis.window = {} // the browser / app
  try {
    network.forgetPropertyNetworkCache()
    await network.loadPropertySuggestionState(client, 'me')
    const first = reads.filter(t => t.startsWith('property_network_')).length
    assert.equal(first, 7)
    await network.loadPropertySuggestionState(client, 'me')
    assert.equal(reads.filter(t => t.startsWith('property_network_')).length, 7, 'second page: no reads')
    await network.notePropertyPromptDismissed(client, 'me', Date.parse('2026-12-05T00:00:00Z'))
    const state = await network.loadPropertySuggestionState(client, 'me')
    assert.equal(state.prompt.work_key, null, 'a prompt change updates the cache in place')
    assert.equal(reads.filter(t => t.startsWith('property_network_')).length, 7)
    await network.setPropertyArea(client, 'me', 'water', true)
    await network.loadPropertySuggestionState(client, 'me')
    assert.equal(reads.filter(t => t.startsWith('property_network_')).length, 14, 'a network change reads again')
  } finally {
    delete globalThis.window
    network.forgetPropertyNetworkCache()
  }
  const before = reads.length
  await network.loadPropertySuggestionState(client, 'me'); await network.loadPropertySuggestionState(client, 'me')
  assert.equal(reads.length - before > 7, true, 'never cached on the server')
})

test('backfill script: dry run by default, same path, thumbnail first', () => {
  const script = read('scripts/backfill-photo-thumbs.mjs')
  assert.match(script, /const apply = args\.includes\('--apply'\)/)
  assert.match(script, /\.rotate\(\)\.resize\(\{ width: max, height: max, fit: 'inside', withoutEnlargement: true \}\)/)
  assert.match(script, /upload\(thumb, small, \{ contentType, cacheControl, upsert: false \}\)[\s\S]*upload\(path, full, \{ contentType, cacheControl, upsert: true \}\)/)
})
