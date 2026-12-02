// Signed-out audit (2 Dec 2026): the small fixes.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('Home: side colours on Find help / Find work, a Sign in button, no repeated tagline, tokens only', () => {
  const home = read('src/screens/LandingScreen.js')
  assert.match(home, /kind:'listing',title:'Find help'.*iconColor:colors\.listingIcon,ink:colors\.listingInk/)
  assert.match(home, /kind:'job',title:'Find work'.*iconColor:colors\.jobIcon,ink:colors\.jobInk/)
  assert.match(home, /<KindTag kind=\{item\.kind\}\/>/)
  assert.match(home, /<Button title="Sign in or join"[\s\S]*?onPress=\{\(\) => navigation\.navigate\('Login'\)\}/)
  assert.doesNotMatch(home, /GET JOBS DONE|'#[0-9a-fA-F]{3,6}'/)
})

test('Near you: one line when no location is chosen', () => {
  const nearby = read('src/components/NearbyControls.js')
  assert.match(nearby, /'Showing all New Zealand · choose a location'/)
  assert.doesNotMatch(nearby, /Choose a location to see nearby results/)
})

test('guest job detail: fixed JOBS · WANTED strip, title scrolls, category once in job colours', () => {
  const detail = read('src/screens/GuestJobDetailScreen.js')
  assert.match(detail, /<SideHeader kind="job" label="JOBS · WANTED" topInset=\{insets\.top\} \/>\s*<ScrollView/)
  assert.doesNotMatch(detail, /styles\.kicker/)
  assert.match(detail, /category: \{ backgroundColor: colors\.jobFill, color: colors\.jobInk/)
})

test('provider profile uses the shared listing card and shared stars; sign in has no tagline or raw hex', () => {
  const profile = read('src/screens/ProviderProfileScreen.js')
  assert.match(profile, /<ServiceListCard key=\{svc\.id\} item=\{item\}/)
  assert.doesNotMatch(profile, /View & book|#FFD700/)
  assert.doesNotMatch(read('src/screens/ReviewsListScreen.js'), /#FFD700/)
  const login = read('src/screens/LoginScreen.js')
  assert.doesNotMatch(login, /GET JOBS DONE|'#[0-9a-fA-F]{3,6}'/)
})
