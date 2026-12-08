import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {PUSH_PROMPT,pushPromptKey,shouldShowPushPrompt} from '../shared/pushPrompt.ts'

const read=f=>readFileSync(new URL('../'+f,import.meta.url),'utf8')

test('"Turn on notifications": only on a phone, with no push token, until dismissed',()=>{
 assert.equal(shouldShowPushPrompt({hasToken:false,dismissed:false,isDevice:true}),true)
 assert.equal(shouldShowPushPrompt({hasToken:true,dismissed:false,isDevice:true}),false)
 assert.equal(shouldShowPushPrompt({hasToken:false,dismissed:true,isDevice:true}),false)
 assert.equal(shouldShowPushPrompt({hasToken:false,dismissed:false,isDevice:false}),false)
 assert.equal(pushPromptKey('u1'),'difm_push_prompt_dismissed_u1')
 assert.equal(PUSH_PROMPT.title,'Turn on notifications')
})

test('app: Account → Notifications shows it with the existing card and rows; Not now is remembered',()=>{
 const screen=read('src/screens/tabs/AccountTabScreen.js'),lib=read('src/lib/pushPrompt.js')
 assert.match(screen,/if \(section !== 'notifications' \|\| !userId\) return/)
 assert.match(screen,/\{pushPrompt && <>\s+<Text style=\{styles\.sectionLabel\}>\{PUSH_PROMPT\.section\}<\/Text>\s+<View style=\{styles\.card\}>\s+<MenuRow icon="notifications-outline" label=\{PUSH_PROMPT\.title\}/)
 assert.match(screen,/const token = await registerForPushNotifications\(\)/)
 assert.match(screen,/onPress: \(\) => Linking\.openSettings\(\)/)
 assert.match(lib,/from\('device_push_tokens'\)\.select\('token'\)\.eq\('user_id', userId\)\.limit\(1\)/)
 assert.match(lib,/AsyncStorage\.setItem\(pushPromptKey\(userId\)/)
 assert.match(lib,/if \(!userId \|\| !Device\.isDevice\) return false/)
})
