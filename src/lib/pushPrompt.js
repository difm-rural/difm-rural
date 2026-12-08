import AsyncStorage from '@react-native-async-storage/async-storage'
import * as Device from 'expo-device'
import { supabase } from './supabase'
import { pushPromptKey, shouldShowPushPrompt } from '../../shared/pushPrompt'

// Whether to show "Turn on notifications" (shared/pushPrompt). Any error → no
// prompt: it's a nudge, never something to get in the way.
export async function loadPushPrompt(userId) {
  try {
    if (!userId || !Device.isDevice) return false
    const [dismissed, { data, error }] = await Promise.all([
      AsyncStorage.getItem(pushPromptKey(userId)),
      supabase.from('device_push_tokens').select('token').eq('user_id', userId).limit(1),
    ])
    if (error) return false
    return shouldShowPushPrompt({ hasToken: !!data?.length, dismissed: !!dismissed, isDevice: true })
  } catch {
    return false
  }
}

export async function dismissPushPrompt(userId) {
  try { if (userId) await AsyncStorage.setItem(pushPromptKey(userId), new Date().toISOString()) } catch { /* best effort */ }
}
