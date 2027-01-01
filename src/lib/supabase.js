import {jobPhotoCache} from './jobPhotoCache'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import 'react-native-url-polyfill/auto'

export const supabaseUrl = 'https://opagkgfxmjqmnvhrcris.supabase.co'
const supabaseAnonKey = 'sb_publishable_Gz5PRvktub4RA5QsIN7n1w_4VGzkLri'

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    storage: AsyncStorage,
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
  },
})

// Clear private bytes even when no image components are mounted.
supabase.auth.onAuthStateChange((_event,session)=>{
  jobPhotoCache.setViewer(session?.user?.id ?? null)
})
