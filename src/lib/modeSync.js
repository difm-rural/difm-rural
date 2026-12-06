// Home mode sync with the member's account (shared/homeModeSync.ts): the phone
// keeps its mode in AsyncStorage (rc:home-mode:<id>, plus when it was chosen and
// whether a Home toggle choice still needs saving); user_preferences keeps the
// last Home toggle choice from any device. The latest choice wins.
//
// No React Native imports beyond AsyncStorage, so it can be unit-tested.
import AsyncStorage from '@react-native-async-storage/async-storage'
import { homeMode, homeModeKey } from '../../shared/homeMode'
import { homeModeAtKey, homeModePendingKey, homeModeRow, reconcileHomeMode, remoteModeStamp } from '../../shared/homeModeSync'
import { loadUserPreferences, updateUserPreferences } from './preferences'

export async function readLocalMode(owner) {
  const pairs = await AsyncStorage.multiGet([homeModeKey(owner), homeModeAtKey(owner), homeModePendingKey(owner)])
  const [mode, at, pending] = pairs.map(([, value]) => value)
  return { stamp: mode ? { mode: homeMode(mode), at: at || null } : null, pending: pending === '1' }
}

// A switch on this phone. 'toggle' (Home) is the member's choice and is synced
// to their account; 'entry' (notifications, referral links) stays on this phone.
export async function saveLocalMode(owner, stamp, via) {
  await AsyncStorage.multiSet([
    [homeModeKey(owner), stamp.mode],
    [homeModeAtKey(owner), stamp.at],
    ...(via === 'toggle' ? [[homeModePendingKey(owner), '1']] : []),
  ])
}

// Save a Home toggle choice to the account. Until it lands it stays pending and
// is pushed again on the next sync (sign-in, or back in the app).
export async function pushMode(owner, stamp) {
  if (!(await updateUserPreferences(homeModeRow(stamp)))) return false
  // Only clear "pending" if no newer choice was made meanwhile.
  if ((await AsyncStorage.getItem(homeModeAtKey(owner))) === stamp.at) await AsyncStorage.removeItem(homeModePendingKey(owner))
  return true
}

// Compare this phone's mode with the account's; returns the mode to show, or
// null if `isCurrent()` turned false (signed out, or a newer switch) meanwhile.
export async function syncMode(owner, isCurrent = () => true) {
  const local = await readLocalMode(owner)
  const prefs = await loadUserPreferences()
  if (!isCurrent()) return null
  const result = reconcileHomeMode(local, remoteModeStamp(prefs))
  if (result.store) await AsyncStorage.multiSet([[homeModeKey(owner), result.store.mode], [homeModeAtKey(owner), result.store.at ?? '']])
  if (result.clearPending) await AsyncStorage.removeItem(homeModePendingKey(owner))
  if (result.push) await pushMode(owner, result.push)
  return isCurrent() ? result.mode : null
}
