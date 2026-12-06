// Mode polish: on Jobs, Listings and Activity the bell, pull-to-refresh
// spinners and the job-alert sheet's radios and switches follow the mode.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const tab=name=>read(`src/screens/tabs/${name}TabScreen.js`)

test('pull-to-refresh spinners use mode primary on iOS and Android',()=>{
 for(const name of ['Jobs','Browse','Activity']){
  const refresh=tab(name).match(/<RefreshControl [^>]*\/>/g)
  assert.ok(refresh?.length,name)
  for(const control of refresh)assert.match(control,/tintColor=\{theme\.primary\} colors=\{\[theme\.primary\]\}/,name)
 }
})

test('Activity bell is mode primary; the red unread badge is unchanged',()=>{
 const activity=tab('Activity')
 assert.match(activity,/<Icon name="notifications-outline" size=\{24\} color=\{theme\.primary\} \/>/)
 assert.match(activity,/barn-badge-red\.png/)
})

test('job-alert sheet: radios and switches follow the mode, off track stays neutral',()=>{
 const jobs=tab('Jobs')
 assert.match(jobs,/'radio-button-on' : 'radio-button-off'\} size=\{21\} color=\{theme\.primary\}/)
 assert.match(jobs,/saveFrequency === option\.value && \[styles\.frequencyOptionActive, \{ borderColor: theme\.primary, backgroundColor: theme\.tint \}\]/)
 assert.equal(jobs.match(/trackColor=\{\{ false: colors\.border, true: theme\.primary \}\} thumbColor=\{theme\.onPrimary\}/g).length,2)
 assert.match(jobs,/<Button theme=\{theme\} title="Create job alert"/)
})

test('other screens keep their brand-green spinners',()=>{
 assert.match(read('src/screens/tabs/HomeTabScreen.js')+read('src/screens/NotificationsScreen.js'),/tintColor=\{colors\.primary\}/)
})
