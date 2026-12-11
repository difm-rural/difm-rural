import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import * as servicePerformance from '../shared/servicePerformance.ts'
import * as postFeedback from '../shared/postFeedback.ts'
import * as formatting from '../shared/formatting.js'

const require = createRequire(import.meta.url)
const babel = code => require('@babel/core').transformSync(code, {configFile: false, babelrc: false, presets: [['@babel/preset-react', {runtime: 'automatic'}]], plugins: ['@babel/plugin-transform-modules-commonjs']}).code
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

// Loads src/lib/listingPerformance.js against a fake supabase.rpc.
function lib(rpc) {
  const calls = []
  const supabase = {rpc: async (name, args) => { calls.push([name, args]); return rpc(name, args) }}
  const exports = {}
  new Function('exports', 'require', babel(read('src/lib/listingPerformance.js')))(exports, name => {
    if (name === './supabase') return {supabase}
    if (name === '../../shared/servicePerformance') return servicePerformance
    if (name === '../../shared/postFeedback') return postFeedback
    throw Error('Missing ' + name)
  })
  return {...exports, calls}
}

test('recordServiceView: one RPC per call, true only when it counted, errors swallowed', async () => {
  let l = lib(async () => ({data: true, error: null}))
  assert.equal(await l.recordServiceView('s1'), true)
  assert.deepEqual(l.calls, [['record_service_view', {p_service_id: 's1'}]])
  assert.equal(await l.recordServiceView(null), false)
  assert.equal(l.calls.length, 1)
  l = lib(async () => ({data: false, error: null}))
  assert.equal(await l.recordServiceView('own'), false)
  l = lib(async () => ({data: null, error: {message: 'function does not exist'}}))
  assert.equal(await l.recordServiceView('s1'), false)
  l = lib(async () => { throw new Error('offline') })
  assert.equal(await l.recordServiceView('s1'), false)
})

test('fetchServiceListingPerformance / fetchMyServicesPerformance normalise rows and swallow errors', async () => {
  const row = {service_id: 's1', views_total: 12, views_7d: 4, enquiries: 3, bookings: '1', website_clicks: 2}
  let l = lib(async name => ({data: name === 'get_service_listing_performance' ? [row] : [row, {service_id: 's2'}], error: null}))
  assert.deepEqual(await l.fetchServiceListingPerformance('s1'), {serviceId: 's1', views: 12, viewsThisWeek: 4, enquiries: 3, bookings: 1, websiteClicks: 2})
  assert.deepEqual(await l.fetchMyServicesPerformance(), {
    s1: {serviceId: 's1', views: 12, viewsThisWeek: 4, enquiries: 3, bookings: 1, websiteClicks: 2},
    s2: {serviceId: 's2', views: 0, viewsThisWeek: 0, enquiries: 0, bookings: 0, websiteClicks: 0},
  })
  l = lib(async () => ({data: null, error: {message: 'Not authorised'}}))
  assert.equal(await l.fetchServiceListingPerformance('s1'), null)
  assert.equal(await l.fetchMyServicesPerformance(), null)
  l = lib(async () => { throw new Error('offline') })
  assert.equal(await l.fetchServiceListingPerformance('s1'), null)
  assert.equal(await l.fetchMyServicesPerformance(), null)
})

test('count wording: plurals, and "this week" only when there are new views', () => {
  const {servicePerformanceLine, jobPerformanceLine} = servicePerformance
  assert.equal(servicePerformanceLine({views: 12, viewsThisWeek: 4, enquiries: 3, bookings: 1}), '12 views · 3 enquiries · 1 booking · 4 this week')
  assert.equal(servicePerformanceLine({views: 1, viewsThisWeek: 0, enquiries: 1, bookings: 0}), '1 view · 1 enquiry · 0 bookings')
  assert.equal(servicePerformanceLine({views: 1, viewsThisWeek: 0, enquiries: 1, bookings: 0, websiteClicks: 0}), '1 view · 1 enquiry · 0 bookings')
  assert.equal(servicePerformanceLine({views: 9, viewsThisWeek: 2, enquiries: 0, bookings: 0, websiteClicks: 1}), '9 views · 0 enquiries · 0 bookings · 2 this week · 1 website click')
  assert.equal(servicePerformanceLine(null), '')
  assert.equal(jobPerformanceLine({providerViews: 12}, 3), '12 provider views · 3 offers')
  assert.equal(jobPerformanceLine({providerViews: 1}, 1), '1 provider view · 1 offer')
})

// Renders My listings with one row and returns the Text strings of that row.
function myListingsRowText(row) {
  const jsx = (type, props) => ({type, props})
  // First state is the services list; `loading` (true) is done.
  let first = true
  const useState = v => { const init = typeof v === 'function' ? v() : v; const out = first ? [[row], () => {}] : [init === true ? false : init, () => {}]; first = false; return out }
  const react = {useState, useEffect() {}, useCallback: fn => fn, useRef: v => ({current: v})}
  const exports = {}
  new Function('exports', 'require', babel(read('src/screens/MyServicesScreen.js')))(exports, name => {
    if (name === 'react') return {...react, default: react, __esModule: true}
    if (name === 'react/jsx-runtime') return {jsx, jsxs: jsx, Fragment: 'Fragment'}
    if (name === 'react-native') return {...Object.fromEntries(['View', 'Text', 'TouchableOpacity', 'FlatList', 'Image', 'RefreshControl', 'ActivityIndicator'].map(v => [v, v])), StyleSheet: {create: v => v}, Alert: {alert() {}}}
    if (name === '../lib/listingPerformance') return {servicePerformanceLine: servicePerformance.servicePerformanceLine, fetchMyServicesPerformance: async () => null}
    if (name === 'react-native-safe-area-context') return {useSafeAreaInsets: () => ({top: 0, bottom: 0})}
    if (name === '@react-navigation/native') return {useFocusEffect() {}}
    if (name.endsWith('/theme/tokens')) return {colors: {}}
    if (name.endsWith('/theme/modeTheme')) return {modeTheme: () => ({})}
    if (name.includes('/components/')) return {__esModule: true, default: name.split('/').at(-1)}
    if (name === '../../shared/formatting.js') return formatting
    if (name.includes('listingAvailability')) return {listingAvailability: () => ({enabled: false}), serviceAreaNeedsFix: () => false, SERVICE_AREA_FIX_TEXT: ''}
    return {}
  })
  const tree = exports.default({navigation: {navigate() {}, setParams() {}}, route: {}})
  const nodes = n => !n || typeof n !== 'object' ? [] : Array.isArray(n) ? n.flatMap(nodes) : [n, ...nodes(n.props?.children)]
  const list = nodes(tree).find(n => n.type === 'FlatList')
  const rowEl = list.props.renderItem({item: row})
  const rendered = rowEl.type(rowEl.props)
  return nodes(rendered).filter(n => n.type === 'Text').map(n => [n.props.children].flat(Infinity).filter(c => typeof c === 'string' || typeof c === 'number').join(''))
}

test('My listings shows views · enquiries · bookings (+ this week) per listing', () => {
  const base = {id: 's1', title: 'Fencing', is_active: true, photos: [], created_at: new Date().toISOString(), category: 'Fencing & Gates', location_name: 'Waitoki'}
  const texts = myListingsRowText({...base, bookingCount: 1, performance: {views: 12, viewsThisWeek: 4, enquiries: 3, bookings: 1}})
  assert.ok(texts.includes('12 views · 3 enquiries · 1 booking · 4 this week'), texts.join(' | '))
  // Counts unavailable (e.g. before the migration): the old booking count stays.
  const fallback = myListingsRowText({...base, bookingCount: 2, performance: null})
  assert.ok(fallback.some(t => t.startsWith('2 booking record')), fallback.join(' | '))
})

test('wiring: views recorded once per mount for non-owners, owner card, job counts stay visible after offers', () => {
  const detail = read('src/screens/ServiceDetailScreen.js')
  assert.match(detail, /if \(uid === service\.provider_id\) \{\s+fetchServiceListingPerformance/)
  assert.match(detail, /else if \(!viewRecorded\.current\) \{\s+viewRecorded\.current = true\s+recordServiceView\(service\.id\)/)
  assert.match(detail, /\{isOwnService && <ServicePerformanceCard performance=\{ownerPerformance\} hasWebsite=\{!!websiteUrl\} \/>\}/)
  assert.match(read('src/components/ServicePerformanceCard.js'), /Views count signed-in members who opened this offering, once each\./)
  const manage = read('src/screens/ManageTaskScreen.js')
  assert.match(manage, /\{job\.status === 'open' \? \(\s+<ListingPerformanceCard\s+compact=\{bids\.length === 0\}\s+oneLine=\{bids\.length > 0\}/)
  const card = read('src/components/ListingPerformanceCard.js')
  assert.match(card, /if \(oneLine\) \{[\s\S]*?jobPerformanceLine\(performance, offerCount\)/)
  // Website: owner counts on My listings and the listing page; visitors recorded.
  const web = read('provider-web/src/app/browse/[id]/page.tsx')
  assert.match(web, /if\(own\)\{try\{const \{data\}=await supabase\.rpc\('get_service_listing_performance'/)
  assert.match(web, /else\{try\{await supabase\.rpc\('record_service_view'/)
  assert.match(read('provider-web/src/app/listings/page.tsx'), /supabase\.rpc\('get_my_services_performance'\)/)
  assert.match(read('provider-web/src/app/listings/manage-card.tsx'), /servicePerformanceLine\(performance\)/)
})

test('migrations: owner-only aggregates, views once per member, any member counts on jobs', () => {
  const sql = read('supabase/migrations/20261129120000_service_listing_views.sql')
  assert.match(sql, /primary key \(service_id, viewer_id\)/)
  assert.match(sql, /revoke all on public\.service_member_views from anon, authenticated/)
  assert.match(sql, /and s\.provider_id <> v_user_id\s+and s\.is_active\s+and s\.closed_at is null/)
  assert.match(sql, /raise exception 'Not authorised'/)
  assert.match(sql, /revoke all on function public\.service_performance_rows\(uuid, uuid\) from public, anon, authenticated/)
  assert.equal((sql.match(/perform public\.refuse_assistant_token\(\)/g) || []).length, 3)
  assert.doesNotMatch(sql, /returns table \([^)]*viewer_id/)
  const jobs = read('supabase/migrations/20261129121000_job_views_any_member.sql')
  assert.doesNotMatch(jobs, /in \('provider', 'both'\)/)
  assert.match(jobs, /perform public\.refuse_assistant_token\(\)/)
})
