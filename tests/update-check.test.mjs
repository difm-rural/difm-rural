import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {UPDATE_CHECK_GAP_MS, fetchUpdateIfAvailable, shouldCheckForUpdate} from '../src/lib/updateCheck.js'

test('checks on first open, then at most every 10 minutes', () => {
  assert.equal(shouldCheckForUpdate(0, 1000), true)
  assert.equal(shouldCheckForUpdate(1000, 1000 + UPDATE_CHECK_GAP_MS - 1), false)
  assert.equal(shouldCheckForUpdate(1000, 1000 + UPDATE_CHECK_GAP_MS), true)
})

test('downloads an available update and reports it ready', async () => {
  let fetched = 0
  const Updates = {checkForUpdateAsync: async () => ({isAvailable: true}), fetchUpdateAsync: async () => { fetched++; return {isNew: true} }}
  assert.equal(await fetchUpdateIfAvailable(Updates), true)
  assert.equal(fetched, 1)
})

test('nothing new, or offline, is simply not ready', async () => {
  let fetched = 0
  assert.equal(await fetchUpdateIfAvailable({checkForUpdateAsync: async () => ({isAvailable: false}), fetchUpdateAsync: async () => { fetched++ }}), false)
  assert.equal(fetched, 0)
  assert.equal(await fetchUpdateIfAvailable({checkForUpdateAsync: async () => { throw new Error('offline') }}), false)
  assert.equal(await fetchUpdateIfAvailable({checkForUpdateAsync: async () => ({isAvailable: true}), fetchUpdateAsync: async () => ({isNew: false})}), false)
})

test('the banner never restarts on its own and is mounted at the app root', async () => {
  const banner = await readFile(new URL('../src/components/UpdateReadyBanner.js', import.meta.url), 'utf8')
  const app = await readFile(new URL('../App.js', import.meta.url), 'utf8')
  // reloadAsync only inside the Restart handler.
  assert.equal(banner.match(/reloadAsync/g).length, 1)
  assert.match(banner, /async function restart\(\)[\s\S]*reloadAsync/)
  assert.match(banner, /__DEV__ \|\| !Updates\.isEnabled/)
  assert.match(app, /<UpdateReadyBanner \/>/)
})
