import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {buildPostFollowupEmail, followupStatusLine, followupUrl, POST_FOLLOWUP_FOOTER} from '../shared/postFollowupEmail.ts'

const require = createRequire(import.meta.url)
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const tip = (key, title) => ({key, title, detail: title + ' detail'})
const job = over => ({kind: 'job', title: 'Fix the gate', url: 'https://ruralconnections.nz/jobs/j1?utm_source=email&utm_campaign=post_followup', offers: 0, views: 0, tips: [], ...over})
const listing = over => ({kind: 'service', title: 'Post & wire fencing', url: 'https://ruralconnections.nz/listings/s1?utm_source=email&utm_campaign=post_followup', views: 0, tips: [], ...over})

test('one item: named subject, greeting, status, up to three tips and a button', () => {
  const email = buildPostFollowupEmail({name: 'Paul', items: [job({views: 8, tips: [tip('photo', 'Add a photo'), tip('budget', 'Add a budget'), tip('description', 'More detail'), tip('connections', 'Invite')]})]})
  assert.equal(email.subject, 'Thanks for posting "Fix the gate" on Rural Connections')
  assert.match(email.text, /^Kia ora Paul, thanks for using Rural Connections\./)
  assert.match(email.text, /8 providers have viewed it/)
  assert.match(email.text, /- Add a photo: /)
  assert.doesNotMatch(email.text, /Invite/) // only the first three tips
  assert.match(email.text, /View your job: https:\/\/ruralconnections\.nz\/jobs\/j1\?utm_source=email&utm_campaign=post_followup/)
  assert.ok(email.text.endsWith(POST_FOLLOWUP_FOOTER))
  assert.match(email.html, />View your job</)
  assert.equal((email.html.match(/<li /g) || []).length, 3)
  assert.match(email.html, /href="https:\/\/ruralconnections\.nz\/jobs\/j1\?utm_source=email&amp;utm_campaign=post_followup"/)
  assert.match(email.html, /Turn off tips on my posts in the app under Account &gt; Notifications\./)
})

test('several items: generic subject, each with its own status and button', () => {
  const email = buildPostFollowupEmail({name: 'Paul', items: [job({offers: 2}), listing({views: 5, tips: [tip('photo', 'Add a photo')]})]})
  assert.equal(email.subject, 'Thanks for posting on Rural Connections')
  assert.match(email.text, /2 offers so far/)
  assert.match(email.text, /Seen by 5 members/)
  assert.match(email.html, />View your job</)
  assert.match(email.html, />View your offering</)
  assert.match(email.html, /Post &amp; wire fencing/) // escaped
})

test('offers and no tips: "off to a good start" instead of tips; statuses omitted when zero', () => {
  const started = buildPostFollowupEmail({items: [job({offers: 1})]})
  assert.match(started.text, /^Kia ora, thanks/)
  assert.match(started.text, /1 offer so far/)
  assert.match(started.text, /You're off to a good start\./)
  assert.doesNotMatch(started.html, /<ul/)
  assert.equal(followupStatusLine(job({})), '')
  assert.equal(followupStatusLine(listing({})), '')
  assert.equal(followupStatusLine(job({views: 1})), '1 provider has viewed it')
  assert.equal(followupStatusLine(listing({views: 1})), 'Seen by 1 member')
  assert.equal(buildPostFollowupEmail({items: []}), null)
})

test('member text can never inject markup', () => {
  const email = buildPostFollowupEmail({name: '<b>x</b>', items: [job({title: '<script>alert(1)</script>', tips: [tip('t', '<img src=x onerror=1>')]})]})
  assert.doesNotMatch(email.html, /<script>|<img src=x|<b>x<\/b>/)
})

test('links: public page with campaign tags, member console for private items or without PUBLIC_WEB_URL', () => {
  const base = {publicBase: 'https://ruralconnections.nz/', consoleBase: 'https://dev.ruralconnections.nz'}
  assert.equal(followupUrl({kind: 'job', id: 'j1', isPublic: true, ...base}), 'https://ruralconnections.nz/jobs/j1?utm_source=email&utm_campaign=post_followup')
  assert.equal(followupUrl({kind: 'service', id: 's1', isPublic: true, ...base}), 'https://ruralconnections.nz/listings/s1?utm_source=email&utm_campaign=post_followup')
  assert.equal(followupUrl({kind: 'job', id: 'j1', isPublic: false, ...base}), 'https://dev.ruralconnections.nz/jobs/j1?utm_source=email&utm_campaign=post_followup')
  assert.equal(followupUrl({kind: 'job', id: 'j1', isPublic: true, publicBase: null, consoleBase: base.consoleBase}), 'https://dev.ruralconnections.nz/jobs/j1?utm_source=email&utm_campaign=post_followup')
})

// Runs the sender's post-followup builder against a fake service-role client.
async function sender(tables, prefs = {email_post_tips: true}) {
  const ts = require('typescript')
  const code = ts.transpileModule(read('supabase/functions/process-email-outbox/post-followup.ts'), {compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022}}).outputText
  const feedback = await import('../shared/postFeedback.ts'), email = await import('../shared/postFollowupEmail.ts')
  const exports = {}
  new Function('exports', 'require', code)(exports, name => name.includes('postFeedback') ? feedback : email)
  const from = table => {
    let rows = table === 'user_preferences' ? [prefs] : table === 'profiles' ? [{full_name: 'Paul Croft'}] : (tables[table] || [])
    const q = {select: () => q, eq: (k, v) => { rows = rows.filter(r => !(k in r) || r[k] === v); return q }, in: (k, v) => { rows = rows.filter(r => v.includes(r[k])); return q },
      maybeSingle: async () => ({data: rows[0] ?? null}), then: (ok, fail) => Promise.resolve({data: rows}).then(ok, fail)}
    return q
  }
  return row => exports.postFollowupEmail({from}, row, {publicBase: 'https://ruralconnections.nz', consoleBase: 'https://dev.ruralconnections.nz'})
}
const payload = items => ({user_id: 'u', payload: {items}})

test('sender: closed items are dropped, all closed cancels, tips switched off cancels', async () => {
  const tables = {
    jobs: [{id: 'j1', title: 'Fix the gate', status: 'open', visibility: 'public', photos: [], description: 'gate', price_type: 'open', requester_id: 'u'},
      {id: 'j2', title: 'Cancelled job', status: 'cancelled', visibility: 'public', requester_id: 'u'}],
    services: [{id: 's1', title: 'Closed listing', is_active: true, closed_at: '2026-11-28', provider_id: 'u'}],
    bids: [{job_id: 'j1', status: 'pending'}, {job_id: 'j1', status: 'withdrawn'}],
    job_provider_views: [{job_id: 'j1'}, {job_id: 'j1'}, {job_id: 'j1'}],
  }
  const build = await sender(tables)
  const one = await build(payload([{type: 'job', id: 'j1'}, {type: 'job', id: 'j2'}, {type: 'service', id: 's1'}]))
  assert.equal(one.subject, 'Thanks for posting "Fix the gate" on Rural Connections')
  assert.match(one.text, /^Kia ora Paul,/)
  assert.match(one.text, /1 offer so far/) // the withdrawn offer isn't counted
  assert.doesNotMatch(one.text, /Cancelled job|Closed listing/)
  assert.equal(await build(payload([{type: 'job', id: 'j2'}, {type: 'service', id: 's1'}])), null)
  assert.equal(await (await sender(tables, {email_post_tips: false}))(payload([{type: 'job', id: 'j1'}])), null)
})

test('migration: once per item, NZ previous day at 08:00, default on, outbox payload rows', () => {
  const sql = read('supabase/migrations/20261129150000_post_followup_email.sql')
  assert.match(sql, /add column if not exists email_post_tips boolean not null default true/)
  assert.match(sql, /primary key \(item_type, item_id\)/)
  assert.match(sql, /or \(email_type = 'post_followup' and notification_id is null and campaign_id is null and payload is not null\)/)
  assert.match(sql, /v_from timestamptz := \(\(v_local::date - 1\)::timestamp\) at time zone 'Pacific\/Auckland'/)
  assert.match(sql, /if not p_force and extract\(hour from v_local\) <> 8 then/)
  assert.match(sql, /'0 19,20 \* \* \*'/)
  assert.match(sql, /not exists \(select 1 from public\.post_followups f/)
  const sender = read('supabase/functions/process-email-outbox/index.ts')
  assert.match(sender, /if \(candidate\.email_type === 'post_followup'\) \{/)
  assert.match(sender, /Deno\.env\.get\('PUBLIC_WEB_URL'\)/)
  assert.match(read('src/screens/tabs/AccountTabScreen.js'), /label="Tips on my posts"/)
})
