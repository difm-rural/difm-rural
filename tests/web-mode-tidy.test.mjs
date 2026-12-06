// provider-web mode tidy: the Home toggle wears the shared mode palette (scoped
// to the toggle), nav icons and type headers are neutral, and the console frame
// stays brand green. Cards keep their type colours.
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {MODE_THEMES as shared} from '../shared/modeThemes.js'
import {MODE_THEMES} from '../src/theme/tokens.js'

const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const css=read('provider-web/src/app/globals.css')

test('MODE_THEMES has one source: shared/modeThemes.js, re-exported by tokens.js',()=>{
 assert.equal(MODE_THEMES,shared)
 assert.match(read('src/theme/tokens.js'),/export \{ MODE_THEMES \} from '\.\.\/\.\.\/shared\/modeThemes\.js'/)
 assert.match(read('shared/modeThemes.d.ts'),/export const MODE_THEMES: \{ property: ModeTheme; work: ModeTheme \}/)
})

test('web Home toggle: each tile gets its own mode palette, set on the toggle only',()=>{
 const toggle=read('provider-web/src/components/home-modes.tsx')
 assert.match(toggle,/import \{MODE_THEMES\} from '@shared\/modeThemes'/)
 for(const name of ['--mode-primary','--mode-on-primary','--mode-tint','--mode-ink'])assert.ok(toggle.includes(`'${name}':`),name)
 assert.match(toggle,/<button key=\{item\.id\} type="button" style=\{modeVars\(item\.id\)\}/)
 // The toggle and the console frame read the --mode-* variables; type-colour rules never do.
 const users=css.split(/\r?\n/).filter(line=>line.includes('var(--mode-'))
 assert.ok(users.some(line=>/^\.home-mode-toggle /.test(line)))
 for(const line of users)assert.doesNotMatch(line,/\.(job|listing)\b|lcard-|attention-icon|notification-(tag|icon)|seasonal-action|side-tag/,line)
})

test('web nav icons are neutral; Jobs/Listings carry no amber or blue',()=>{
 const shell=read('provider-web/src/components/app-shell.tsx')
 assert.doesNotMatch(shell,/--job-|--listing-|colorDark/)
 assert.match(shell,/<Icon size=\{18\} \/>/);assert.match(shell,/<Icon size=\{21\}\/>/)
 // The frame follows the mode (tests/web-mode-frame.test.mjs); posting-flow controls stay brand green.
 assert.match(css,/\.lform-kind\.active \{ background: var\(--forest\)/)
 assert.match(css,/\.job-steps button\[aria-current="step"\] \{ background: var\(--forest\)/)
})

test('web type headers are neutral; cards, tags, prices and icons keep type colours',()=>{
 assert.match(css,/\.work-head \{ padding-top: 16px; \}/)
 assert.doesNotMatch(css,/\.work-head\.(job|listing)-head|\.work-kicker\.(job|listing)/)
 assert.match(css,/\.work-kicker \{[^}]*color: var\(--muted\)/)
 for(const rule of ['.lcard-sidetag.job','.lcard-price.listing','.attention-icon.job','.notification-tag.listing','.seasonal-action.job'])
  assert.ok(css.split(/\r?\n/).some(line=>line.startsWith(rule+' {')&&/var\(--(job|listing)-/.test(line)),rule)
})
