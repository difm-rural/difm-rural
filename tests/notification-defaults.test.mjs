import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')
const sql = await read('supabase/migrations/20261129090000_notification_defaults_on.sql')
const app = await read('src/screens/tabs/AccountTabScreen.js')
const web = await read('provider-web/src/app/account/notifications/page.tsx')

test('daily push summary and Strong-match job alerts default on; seasonal emails stay opt-in', () => {
  assert.match(sql, /alter column daily_digest set default true/)
  assert.match(sql, /alter column opportunity_alert_mode set default 'instant'/)
  assert.doesNotMatch(sql, /email_seasonal/)
  assert.match(app, /setDailyDigest\(prefs\?\.daily_digest !== false\)/)
  assert.match(app, /setOpportunityMode\(prefs\?\.opportunity_alert_mode \|\| 'instant'\)/)
  assert.match(app, /setEmailSeasonal\(!!prefs\?\.email_seasonal\)/)
  assert.match(web, /daily_digest:prefs\?\.daily_digest!==false/)
  assert.match(web, /opportunity_alert_mode \|\| 'instant'/)
  assert.match(web, /email_seasonal:!!prefs\?\.email_seasonal/)
})

test('every member gets a preferences row, without a burst of alerts for existing matches', () => {
  assert.match(sql, /insert into public\.user_preferences \(user_id\)\s+select p\.id from public\.profiles p/)
  assert.match(sql, /after insert on public\.profiles/)
  // The deliver-on-change trigger is off while switching, and current matches are stored as notified.
  const off = sql.indexOf('disable trigger preferences_refresh_opportunities')
  const on = sql.indexOf('enable trigger preferences_refresh_opportunities')
  assert.ok(off > 0 && on > off && sql.indexOf("set opportunity_alert_mode = 'instant'") > off && sql.indexOf("set opportunity_alert_mode = 'instant'") < on)
  assert.match(sql, /c\.reasons, now\(\)\s+from public\.opportunity_candidates c/)
  // Members on the daily job summary keep it.
  assert.match(sql, /where opportunity_alert_mode = 'off'/)
})
