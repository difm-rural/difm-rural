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
  assert.match(nearby, /nearby.point && nearby.radius !== null .*: 'All New Zealand'/)
  assert.match(nearby, /nearby.point .*'Change' : 'Choose town'/)
  const web = read('public-web/src/components/nearby-controls.tsx')
  assert.ok(web.includes("location.point?location.label:'All New Zealand'"))
  assert.ok(web.includes("location.point&&<label>"))
  assert.ok(web.includes("location.point?'Change':'Choose town'"))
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

// --- Medium fixes: one sign-in prompt, guest tabs, guest jobs feed ---------------
import {createRequire} from 'node:module'
const require = createRequire(import.meta.url)

function signInPrompt(prompt) {
  const code = require('@babel/core').transformSync(read('src/components/SignInPrompt.js'), {configFile: false, babelrc: false,
    presets: [['@babel/preset-react', {runtime: 'automatic'}]], plugins: ['@babel/plugin-transform-modules-commonjs']}).code
  const el = (type, props) => ({type, props}), log = {navigation: [], closed: 0, alerts: []}
  const react = {useState: v => [v, () => {}], __esModule: true}; react.default = react
  const modules = {react, 'react/jsx-runtime': {jsx: el, jsxs: el},
    'react-native': {Alert: {alert: (...a) => log.alerts.push(a)}, StyleSheet: {create: v => v, absoluteFill: {}, absoluteFillObject: {}},
      ...Object.fromEntries(['Modal', 'Text', 'TouchableOpacity', 'View'].map(n => [n, n]))},
    '../theme/tokens': {colors: {}}}
  const exp = {}; new Function('exports', 'require', code)(exp, n => modules[n])
  const tree = exp.default({prompt, navigation: {navigate: (...v) => log.navigation.push(v)}, onClose: () => log.closed++})
  const nodes = n => !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)]
  const button = label => nodes(tree).find(n => n.props?.accessibilityLabel === label)
  return {tree, log, button}
}

test('SignInPrompt saves first, then opens email sign-in with the chosen intent; Not now just closes', async () => {
  const saved = []
  const s = signInPrompt({title: 'Sign in to post a job', message: 'Nothing is posted until you review it.', save: async () => { saved.push('post-job') }})
  assert.equal(s.tree.props.visible, true)
  await s.button('Sign in').props.onPress()
  assert.deepEqual(saved, ['post-job'])
  assert.deepEqual(s.log.navigation, [['Login', {intent: 'login'}]])
  await s.button('Create account').props.onPress()
  assert.deepEqual(s.log.navigation.at(-1), ['Login', {intent: 'register'}])
  s.button('Not now').props.onPress()
  assert.equal(s.log.navigation.length, 2)
  // save() returning false (the screen already explained what to fix) stops before Login.
  const stop = signInPrompt({title: 't', save: async () => false})
  await stop.button('Sign in').props.onPress()
  assert.deepEqual(stop.log.navigation, []); assert.equal(stop.log.closed, 1)
  assert.equal(signInPrompt(null).tree.props.visible, false)
})

test('every guest gate uses the shared SignInPrompt (no Alert or one-off sheets)', () => {
  for (const file of ['src/screens/LandingScreen.js', 'src/screens/tabs/BrowseTabScreen.js', 'src/screens/GuestJobDetailScreen.js',
    'src/screens/GuestJobFeedScreen.js', 'src/screens/ServiceDetailScreen.js', 'src/screens/BookingConfirmScreen.js']) {
    const source = read(file)
    assert.match(source, /<SignInPrompt prompt=\{signIn\} navigation=\{navigation\} onClose=\{\(\) => setSignIn\(null\)\} \/>/, file)
    assert.doesNotMatch(source, /Alert\.alert\('Sign in|AuthSheet|showAuthSheet/, file)
  }
})

test('guest tabs match signed in: Home / Jobs / Listings / Account, side-coloured', () => {
  const home = read('src/screens/LandingScreen.js')
  assert.match(home, /navigation\.navigate\('GuestJobFeed'\)[\s\S]*?<Icon name="hammer-outline" size=\{22\} color=\{colors\.jobIcon\} \/>/)
  assert.match(home, /navigation\.navigate\('ServicesList'\)[\s\S]*?<Icon name="construct-outline" size=\{22\} color=\{colors\.listingIcon\} \/>/)
  assert.doesNotMatch(home, /setMode|>Post<\/Text>/)
})

test('guest jobs feed: fixed JOBS · WANTED strip; title, search, chips and Post a job scroll', () => {
  const feed = read('src/screens/GuestJobFeedScreen.js')
  assert.match(feed, /<SideHeader kind="job" label="JOBS · WANTED" topInset=\{insets\.top\} \/>\s*<ScrollView alwaysBounceVertical/)
  assert.match(feed, /<Button title="Post a job"/)
  assert.doesNotMatch(feed, /rgba\(|'#[0-9a-fA-F]{3,6}'/)
})

test('post a job wizard uses colour tokens only', () => {
  for (const file of ['PostJobHeader', 'PostJobStep1JobType', 'PostJobStep2Location', 'PostJobStep3Details', 'PostJobStep4Budget', 'PostJobStep5Review'])
    assert.doesNotMatch(read(`src/screens/postjob/${file}.js`), /'#[0-9a-fA-F]{3,8}'|"#[0-9a-fA-F]{3,8}"|rgba\(/, file)
})

test('public listing contact comes before photos and written reviews with all reviews reachable',()=>{
 const detail=read('public-web/src/components/public-listing-detail.tsx')
 const action=detail.indexOf('Sign in to enquire')
 assert.ok(action>0 && action<detail.indexOf('className="public-photos"'))
 assert.ok(detail.indexOf('Sign in to request a booking')<detail.indexOf('id="reviews"'))
 assert.match(detail,/neq\('comment',''\).limit\(2\)/)
 assert.ok(detail.includes('All reviews ('))
})
