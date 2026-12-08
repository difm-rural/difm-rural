// "Turn on notifications" (Account → Notifications): shown once to a signed-in
// user with no push token on record, so messages don't rely on email alone.
// Gone for good once they turn it on (a token appears) or tap "Not now"
// (remembered on this device). Phones only: push can't work on an emulator.

export const PUSH_PROMPT = {
  section: 'Phone',
  title: 'Turn on notifications',
  body: "Get messages and offers on this phone, not just by email",
  dismiss: 'Not now',
  onTitle: 'Notifications on',
  onBody: "You'll get messages and offers on this phone.",
  offTitle: 'Notifications are off',
  offBody: 'Allow notifications for Rural Connections in your phone settings.',
  openSettings: 'Open settings',
} as const

export function shouldShowPushPrompt({ hasToken, dismissed, isDevice }: { hasToken: boolean; dismissed: boolean; isDevice: boolean }): boolean {
  return isDevice && !hasToken && !dismissed
}

// Per user, so a shared phone asks each person once.
export const pushPromptKey = (userId: string) => `difm_push_prompt_dismissed_${userId}`
