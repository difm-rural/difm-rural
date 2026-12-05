// One-off: give photos stored before thumbnails existed the same treatment as
// new uploads (shared/photos.ts). For every original in service-photos and
// job-photos that has no "_thumb" next to it:
//   - download it,
//   - re-encode it with its longest side at most 1600px, quality 80, EXIF
//     stripped (orientation applied first),
//   - make a 400px "_thumb" copy,
//   - upload the thumbnail, then the resized original under the SAME path
//     (so the URLs saved in jobs.photos / services.photos keep working), both
//     with Cache-Control max-age=31536000.
// .webp stays WebP; everything else is stored as JPEG.
//
// Dry run by default (lists what it would do). Run against one project at a
// time, dev first:
//   $env:SUPABASE_URL='https://<ref>.supabase.co'; $env:SUPABASE_SERVICE_ROLE_KEY='<service role key>'
//   node scripts/backfill-photo-thumbs.mjs            # dry run
//   node scripts/backfill-photo-thumbs.mjs --apply    # do it
// Optional: --bucket job-photos (one bucket), --limit 5 (first N photos).
// Safe to re-run: a photo that already has a thumbnail is skipped.
import { createClient } from '@supabase/supabase-js'
import sharp from 'sharp'
import { PHOTO_CACHE_SECONDS, PHOTO_MAX, PHOTO_QUALITY, THUMB_MAX, THUMB_QUALITY, thumbPath } from '../shared/photos.ts'

const BUCKETS = ['service-photos', 'job-photos']
const args = process.argv.slice(2)
const apply = args.includes('--apply')
const only = args.includes('--bucket') ? args[args.indexOf('--bucket') + 1] : null
const limit = args.includes('--limit') ? Number(args[args.indexOf('--limit') + 1]) : Infinity

const url = process.env.SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!url || !key) {
  console.error('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (service role) first.')
  process.exit(1)
}
const supabase = createClient(url, key, { auth: { persistSession: false } })

// Every object path in a bucket (storage lists one folder level at a time).
async function listAll(bucket, prefix = '') {
  const paths = []
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } })
    if (error) throw new Error(`${bucket}/${prefix}: ${error.message}`)
    for (const item of data) {
      const path = prefix ? `${prefix}/${item.name}` : item.name
      if (item.id === null) paths.push(...await listAll(bucket, path)) // a folder
      else if (item.name !== '.emptyFolderPlaceholder') paths.push({ path, size: item.metadata?.size ?? 0 })
    }
    if (data.length < 1000) break
  }
  return paths
}

// The photo, oriented, at most `max` px on its longest side, without metadata.
function encode(input, max, quality, webp) {
  const image = sharp(input, { failOn: 'none' }).rotate().resize({ width: max, height: max, fit: 'inside', withoutEnlargement: true })
  return webp ? image.webp({ quality: Math.round(quality * 100) }).toBuffer() : image.jpeg({ quality: Math.round(quality * 100), mozjpeg: true }).toBuffer()
}

const cacheControl = String(PHOTO_CACHE_SECONDS)
let done = 0, failed = 0, before = 0, after = 0
for (const bucket of BUCKETS.filter(b => !only || b === only)) {
  const objects = await listAll(bucket)
  const names = new Set(objects.map(o => o.path))
  const todo = objects.filter(o => { const t = thumbPath(o.path); return t && !names.has(t) }).slice(0, limit)
  console.log(`${bucket}: ${objects.length} objects, ${todo.length} originals without a thumbnail (${(todo.reduce((s, o) => s + o.size, 0) / 1048576).toFixed(1)} MB)`)
  for (const { path, size } of todo) {
    const thumb = thumbPath(path)
    if (!apply) { console.log(`  would process ${path} (${(size / 1024).toFixed(0)} KB) → ${thumb}`); continue }
    try {
      const { data, error } = await supabase.storage.from(bucket).download(path)
      if (error) throw error
      const input = Buffer.from(await data.arrayBuffer())
      const webp = /\.webp$/i.test(path)
      const contentType = webp ? 'image/webp' : 'image/jpeg'
      const full = await encode(input, PHOTO_MAX, PHOTO_QUALITY, webp)
      const small = await encode(input, THUMB_MAX, THUMB_QUALITY, webp)
      // Thumbnail first: if it fails the original is left as it was.
      const t = await supabase.storage.from(bucket).upload(thumb, small, { contentType, cacheControl, upsert: false })
      if (t.error) throw t.error
      const f = await supabase.storage.from(bucket).upload(path, full, { contentType, cacheControl, upsert: true })
      if (f.error) throw f.error
      done++; before += input.length; after += full.length + small.length
      console.log(`  ok ${path}: ${(input.length / 1024).toFixed(0)} KB → ${(full.length / 1024).toFixed(0)} KB + thumb ${(small.length / 1024).toFixed(0)} KB`)
    } catch (error) {
      failed++
      console.log(`  FAILED ${path}: ${error?.message || error}`)
    }
  }
}
if (apply) console.log(`\nDone: ${done} photos, ${failed} failed. ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(1)} MB (originals + thumbnails).`)
else console.log('\nDry run. Add --apply to process these.')
process.exit(failed ? 1 : 0)
