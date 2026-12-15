import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {availabilityDisplay} from '../shared/providerAvailability.ts'

// Web console QA pass (Dec 2026): dead-end job links from My Property, the
// saved-jobs tab name, a stale availability choice, "Open to offers" on closed
// jobs, the duplicated Menu badge and the blank saved-provider avatar.
const root=new URL('../provider-web/src/',import.meta.url)
const read=path=>readFileSync(new URL(path,root),'utf8')

test('My Work pages put the console in My Work, so their job links reach Find local work', () => {
  for (const page of ['app/jobs/saved/page.tsx', 'app/connections/invitations/page.tsx']) {
    const source = read(page)
    assert.match(source, /import \{EnsureMode\} from '@\/components\/ensure-mode'/, page)
    assert.match(source, /<AppShell[^>]*><EnsureMode mode="work"\/>/, page)
  }
  // Saved searches & alerts also holds My Property provider alerts, so only its
  // "Find jobs" button switches mode.
  const interests = read('app/account/interests/page.tsx')
  assert.doesNotMatch(interests, /EnsureMode/)
  assert.match(interests, /<WorkModeLink href="\/jobs" className="lform-save">Find jobs<\/WorkModeLink>/)
  assert.match(read('components/work-mode-link.tsx'), /onNavigate=\{event=>\{onNavigate\?\.\(event\);setMode\('work','entry'\)\}\}/)
})

test('saved jobs: the tab is "Find work", and "Open to offers" only shows on open jobs', () => {
  const saved = read('app/jobs/saved/page.tsx')
  assert.match(saved, /<Link href="\/jobs">Find work<\/Link>/)
  assert.doesNotMatch(saved, /All jobs/)
  assert.match(saved, /priceLabel:j\.price_type==='fixed'\?nzMoney\(j\.price\):j\.status==='open'\?'Open to offers':null/)
})

test('availability: an expired choice is not preselected', () => {
  const page = read('app/account/availability/page.tsx')
  assert.match(page, /defaultChecked=\{\(current\.stale\?'unknown':p\?\.availability_status\)===o\.value\}/)
  const now = new Date('2026-12-14T09:00:00+13:00')
  const eightDaysAgo = new Date(now.getTime() - 8 * 86400000).toISOString()
  assert.equal(availabilityDisplay('available_now', null, eightDaysAgo, now).stale, true)
  assert.equal(availabilityDisplay('available_now', null, now.toISOString(), now).stale, undefined)
})

test('mobile Menu button carries no badge (the bell and Activity tab already show the counts)', () => {
  const shell = read('components/app-shell.tsx')
  assert.match(shell, /<span>\{menuOpen\?'Close':'Menu'\}<\/span><\/button>/)
  assert.doesNotMatch(shell, /Math\.max\(counts\.messages,counts\.notifications\)/)
})

test('saved providers without a photo show their initial, like the other My People list', () => {
  const page = read('app/connections/page.tsx')
  assert.match(page, /\{person\.avatar_url\?<img className="account-avatar" src=\{person\.avatar_url\} alt=""\/>:<span className="account-avatar account-initial">\{\(person\.full_name\|\|person\.display_name\)\?\.slice\(0,1\)\|\|'\?'\}<\/span>\}/)
})
