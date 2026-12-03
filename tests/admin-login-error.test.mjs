// Admin sign-in never shows Supabase's raw error text (it can be "{}").
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

test('admin sign-in shows a plain message when the code cannot be sent', () => {
  const form = readFileSync(new URL('../admin-web/src/app/login/login-form.tsx', import.meta.url), 'utf8')
  assert.match(form, /if \(signInError\) setError\(sendCodeFailure\(signInError\)\)/)
  assert.doesNotMatch(form, /setError\(signInError\.message\)/)
  assert.match(form, /Could not send your sign-in code\. Check the email address and try again in a minute\./)
})
