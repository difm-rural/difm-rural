import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {localityFromAddress} from '../shared/locality.ts'

// Line endings normalised: a Windows checkout (core.autocrlf) has CRLF, and
// these regexes expect LF.
const lf = text => text.replace(/\r\n/g, '\n')
const account = lf(await readFile(new URL('../src/screens/tabs/AccountTabScreen.js', import.meta.url), 'utf8'))
const providerProfile = lf(await readFile(new URL('../src/screens/ProviderProfileScreen.js', import.meta.url), 'utf8'))

test('profile locations show the town, never the street or postcode', () => {
  assert.equal(localityFromAddress('42 Rata Road, Waitoki 0871, New Zealand'), 'Waitoki')
  assert.equal(localityFromAddress('42 Rata Road, Waitoki, New Zealand'), 'Waitoki')
  assert.equal(localityFromAddress('5 Main Street'), '')
  // Both screens use the shared helper, not the old slice that leaked the street.
  for (const source of [account, providerProfile]) {
    assert.match(source, /localityFromAddress\(addr\)/)
    assert.doesNotMatch(source, /parts\.slice\(-3, -1\)/)
  }
  assert.match(account, /getDisplayLocation\(profile\.address, profile\.region\) \|\| '—'/)
  assert.doesNotMatch(account, /\|\| profile\.address \|\| '—'/)
})

test('Account hub: grouped cards, sections and titles', () => {
  for (const label of ['Your marketplace', 'Notifications', 'Account', 'Support'])
    assert.match(account, new RegExp(`sectionLabel}>${label}</Text>`), label)
  for (const section of ['profile', 'account', 'privacy', 'availability', 'notifications', 'about'])
    assert.match(account, new RegExp(`section === '${section}'\\s+&&`), section)
  assert.match(account, /account:\s+'Contact & login'/)
  assert.match(account, /privacy:\s+'Privacy & security'/)
  assert.doesNotMatch(account, /HubButton|helpContent|Provider tools|My ratings/)
  // The "Open availability" notification lands on the new Availability section.
  assert.match(account, /setSection\('availability'\)\n\s+navigation\.setParams\(\{ openAvailability: undefined \}\)/)
  assert.match(account, /showAssistants && <MenuRow/)
})

test('Account header: rating stat, singular month, no Back on the hub, quiet log out', () => {
  assert.match(account, /<Stat number=\{ratingNumber\} label=\{ratingLabel\} \/>/)
  assert.match(account, /monthsOnboard === 1 \? 'Month onboard' : 'Months onboard'/)
  assert.match(account, /section === 'hub' \? \(\s*<Text style=\{styles\.brandLabel\}>/)
  assert.doesNotMatch(account, /variant="destructive"\s+title="Log out"/)
  assert.match(account, /style=\{styles\.logout\}[\s\S]*Log out[\s\S]*Version \{appVersion\}/)
  assert.match(account, /cameraBtn: \{[\s\S]*?backgroundColor: colors\.primary,\s+borderWidth: 2,\s+borderColor: colors\.white/)
})
