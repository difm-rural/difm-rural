// shared/*.ts imports siblings with a .ts extension (the rc-mcp edge function
// bundles shared/ with Deno, which needs it). Both Next.js sites type-check
// shared/ during `next build`, so each must allow .ts import extensions, or the
// Vercel build fails with TS5097.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'

for (const site of ['provider-web', 'public-web']) {
  test(`${site} tsconfig allows .ts import extensions`, () => {
    const config = JSON.parse(readFileSync(new URL(`../${site}/tsconfig.json`, import.meta.url), 'utf8'))
    assert.equal(config.compilerOptions.allowImportingTsExtensions, true)
    assert.equal(config.compilerOptions.noEmit, true)
  })
}
