// Switching the Home mode from outside React (notification taps, referral
// links), so a member never lands on an item the current mode hides. ModeProvider
// (src/context/ModeContext.js) registers the live mode; ModeSwitchToast listens
// for switches and shows "Switched to My Work" for two seconds.
//
// Plain JS (no React Native) so it can be unit-tested.

let controller = null
const listeners = new Set()

export function registerModeController(next) {
  controller = next
  return () => { if (controller === next) controller = null }
}

// Make `mode` ('property' | 'work') current. Returns true only when the mode
// actually changed (then listeners hear about it); false when it was already
// right, unknown, or nothing is registered.
export function ensureMode(mode) {
  if (!controller || (mode !== 'property' && mode !== 'work')) return false
  if (controller.get() === mode) return false
  controller.set(mode)
  listeners.forEach(listener => listener(mode))
  return true
}

export function onModeSwitched(listener) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// The side a member is on for a job or booking: the owner / requester is
// getting help (Property); the provider or offerer is offering it (Work).
export function modeForRole(viewerRole) {
  return viewerRole === 'provider' ? 'work' : 'property'
}

export function modeSwitchMessage(mode) {
  return mode === 'work' ? 'Switched to My Work' : 'Switched to My Property'
}
