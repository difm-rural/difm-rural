import { supabase } from './supabase'
import { uploadPhoto } from './photoThumbs'

export function getPhotoUri(photo) {
  return typeof photo === 'string' ? photo : photo?.uri
}

export function isRemotePhoto(photo) {
  return typeof photo === 'string' && photo.startsWith('http')
}

// Photos for AsyncStorage (guest drafts): keep uri/fileName/mimeType, drop the
// large base64 blob — the local file:// uri stays valid within the session.
export function toStorablePhoto(photo) {
  if (typeof photo === 'string') return photo
  return { uri: photo?.uri, fileName: photo?.fileName, mimeType: photo?.mimeType }
}

// Uploads any local photos to the job-photos bucket and returns the full list
// of public URLs (already-remote photos are passed through unchanged).
//
// Stored under the uploader's own folder: <user id>/<job id>/<file> — storage
// only lets you add photos to your own folder.
export async function uploadJobPhotos(jobId, photos = []) {
  const localPhotos = photos.filter(p => !isRemotePhoto(p))
  const urls = photos.filter(isRemotePhoto)
  if (!localPhotos.length) return urls
  const { data: { session } } = await supabase.auth.getSession()
  const userId = session?.user?.id
  if (!userId) return urls
  for (let i = 0; i < localPhotos.length; i++) {
    try {
      const photo    = localPhotos[i]
      const uri      = getPhotoUri(photo)
      if (!uri) continue
      // 1600px JPEG + 400px thumbnail, a new name each time (shared/photos.ts).
      const path     = `${userId}/${jobId}/${Date.now()}_${i}.jpg`
      const { publicUrl } = await uploadPhoto(supabase, 'job-photos', path, typeof photo === 'string' ? { uri } : photo)
      if (publicUrl) urls.push(publicUrl)
    } catch { /* skip failed photo */ }
  }
  return urls
}
