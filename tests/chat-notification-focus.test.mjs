import * as offers from '../shared/offers.ts'
import * as chatEvents from '../shared/chatEvents.ts'
import * as chatWindow from '../shared/chatWindow.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import test from 'node:test'
const require = createRequire(import.meta.url)
const { transformSync } = require('@babel/core')
const source = await readFile(new URL('../src/screens/ChatScreen.js', import.meta.url), 'utf8')
const compiled = transformSync(source, { babelrc: false, configFile: false,
  plugins: ['@babel/plugin-transform-react-jsx', '@babel/plugin-transform-modules-commonjs'] }).code

for (const subject of [{serviceId:'listing'},{jobId:'job'},{bookingId:'booking'}]) test(Object.keys(subject)[0]+' reads only visible messages from the selected sender', async () => {
  let visible, pair, foreground
  const appState={currentState:'active',addEventListener(_,fn){foreground=fn;return {remove(){}}}}
  const item={id:'m',created_at:'2026-12-30T01:02:03Z',sender_id:'person',receiver_id:'me'}
  let focusEffect
  const reads = []
  const channels = []
  const removed = []
  const query = { select() { return query }, eq() { return query }, or(value) { pair=value;return query }, single(){return {}},maybeSingle(){return {}},
    async order() { return { data: [item], error: null } } }
  const client = {
    auth: { async getUser() { return { data: { user: { id: 'me' } }, error: null } } },
    from() { return query },
    channel() {
      const handlers = []
      const channel = { handlers, on(event, filter, callback) { handlers.push({ filter, callback }); return channel }, subscribe() { return channel } }
      channels.push(channel); return channel
    },
    removeChannel(channel) { removed.push(channel) },
  }
  const react = { createElement: (_,props) => {if(props?.onViewableItemsChanged)visible=props.onViewableItemsChanged;return null}, useCallback: callback => callback,
    useRef: value => ({ current: value }), useState: value => [value, () => {}] }
  const mocks = {
    react,
    'react-native': { AppState:appState,StyleSheet: { create: value => value }, Platform: { OS: 'ios' }, Alert: { alert() {} } },
    '@react-navigation/native': { useFocusEffect(callback) { focusEffect = callback } },
    'react-native-safe-area-context': { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
    'expo-image-picker': {}, '../lib/supabase': { supabase: client },
    '../theme/tokens': { colors: {} }, '../components/Icon': () => null,
    '../components/EnquiryPersonCard': () => null,
    '../components/SideHeader': () => null,
    '../lib/shrinkPhoto': { PHOTO_MAX: 1600, shrinkPhoto: async asset => asset },
    '../lib/photoThumbs': { uploadPhoto: async () => ({ publicUrl: 'https://store/job-photos/p.jpg' }) },
    '../lib/location': {}, '../../shared/chatEvents': chatEvents, '../../shared/chatWindow': chatWindow, '../../shared/offers':offers, '../lib/notifications': { async markNotificationsReadFor(params) { reads.push(params) } },
  }
  const module = { exports: {} }
  vm.runInNewContext(`(function(require,module,exports){${compiled}\n})`, { console, setTimeout })(
    name => { if (!(name in mocks)) throw new Error(`Unexpected import: ${name}`); return mocks[name] }, module, module.exports)
  module.exports.default({ route: { params: { ...subject, otherUserId: 'person', jobTitle: 'Grazing' } }, navigation: {} })
  const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
  const blur = focusEffect()
  await settle()
  assert.equal(reads.length,0)
  if(!subject.bookingId) assert.equal(pair,'and(sender_id.eq.me,receiver_id.eq.person),and(sender_id.eq.person,receiver_id.eq.me)')
  appState.currentState='background'
  visible({viewableItems:[{item}]})
  assert.equal(reads.length,0)
  appState.currentState='active'
  foreground('active')
  assert.equal(reads.length, 1)
  assert.equal(reads[0].through,item.created_at)
  assert.equal(reads[0].senderId, 'person')
  const receive = channels[0].handlers[0].callback
  blur()
  assert.equal(removed.length, 1)
  receive({ new: { id: 'later', sender_id: 'person', receiver_id: 'me' } })
  assert.equal(reads.length, 1, 'off-screen messages stay unread')
  const closeAgain = focusEffect()
  await settle()
  assert.equal(reads.length, 2, 'returning to chat acknowledges visible messages')
  closeAgain()
})
