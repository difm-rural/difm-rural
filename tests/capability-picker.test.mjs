import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {capabilityGroups, isGroupExpanded, selectedSkillGroups} from '../src/lib/capabilityGroups.js'
import {CATEGORY_CAPABILITIES, ALL_CAPABILITIES} from '../shared/categories.ts'

const CATALOGUE = {
  'Fencing & Gates': ['Post and wire fencing', 'Electric fencing', 'Gate installation'],
  'Water & Drainage': ['Septic pump-outs', 'Trough repairs'],
  'Spraying & Pest Control': ['Drone spraying', 'Possum trapping'],
}

test('no search: every category, closed unless something in it is selected', () => {
  const groups = capabilityGroups(['Electric fencing'], '', CATALOGUE)
  assert.deepEqual(groups.map(g => [g.category, g.caps.length, g.selectedCount, g.defaultExpanded]), [
    ['Fencing & Gates', 3, 1, true],
    ['Water & Drainage', 2, 0, false],
    ['Spraying & Pest Control', 2, 0, false],
  ])
})

test('search filters across all categories, case-insensitive, and opens the matches', () => {
  const groups = capabilityGroups([], '  FENCING ', CATALOGUE)
  assert.deepEqual(groups.map(g => [g.category, g.caps, g.defaultExpanded]), [
    ['Fencing & Gates', ['Post and wire fencing', 'Electric fencing', 'Gate installation'], true],
  ])
  // A capability match in another category.
  assert.deepEqual(capabilityGroups([], 'trap', CATALOGUE).map(g => [g.category, g.caps]), [['Spraying & Pest Control', ['Possum trapping']]])
  // The selected count is for the whole category, not just the matches.
  assert.equal(capabilityGroups(['Electric fencing', 'Gate installation'], 'gate', CATALOGUE)[0].selectedCount, 2)
  assert.deepEqual(capabilityGroups([], 'zzz', CATALOGUE), [])
})

test('the real taxonomy: searching finds capabilities from ALL_CAPABILITIES only', () => {
  const groups = capabilityGroups([], 'spray')
  assert.ok(groups.length > 0)
  for (const g of groups) for (const cap of g.caps) assert.ok(ALL_CAPABILITIES.includes(cap))
  assert.equal(capabilityGroups([]).length, Object.keys(CATEGORY_CAPABILITIES).length)
})

test('collapse state: a toggle overrides the default, either way', () => {
  const [open, closed] = [{category: 'A', defaultExpanded: true}, {category: 'B', defaultExpanded: false}]
  assert.equal(isGroupExpanded(open), true)
  assert.equal(isGroupExpanded(closed), false)
  assert.equal(isGroupExpanded(open, {A: false}), false)
  assert.equal(isGroupExpanded(closed, {B: true}), true)
  assert.equal(isGroupExpanded(closed, {A: true}), false)
})

test('summary shows only selected skills, grouped in taxonomy order, keeping unknown ones', () => {
  assert.deepEqual(selectedSkillGroups(['Drone spraying', 'Electric fencing', 'Old skill'], CATALOGUE), [
    {category: 'Fencing & Gates', caps: ['Electric fencing']},
    {category: 'Spraying & Pest Control', caps: ['Drone spraying']},
    {category: 'Other', caps: ['Old skill']},
  ])
  assert.deepEqual(selectedSkillGroups([], CATALOGUE), [])
})

test('picker wiring: collapsible headers, search resets toggles, solid selected chips with a tick', async () => {
  const picker = await readFile(new URL('../src/components/CapabilityPicker.js', import.meta.url), 'utf8')
  const account = await readFile(new URL('../src/screens/tabs/AccountTabScreen.js', import.meta.url), 'utf8')
  assert.match(picker, /useEffect\(\(\) => \{ setOverrides\(\{\}\) \}, \[query\]\)/)
  assert.match(picker, /· \{group\.selectedCount\} selected/)
  assert.match(picker, /accessibilityState=\{\{ expanded: open \}\}/)
  assert.match(picker, /chipSelected:\s+\{ backgroundColor: colors\.primary, borderColor: colors\.primary \}/)
  assert.match(picker, /chipTextSelected: \{ color: colors\.white \}/)
  assert.match(picker, /\{isSel && <Icon name="checkmark"/)
  // Profile details: read-only summary, Edit skills opens the Skills section, which goes back to Profile.
  assert.match(account, /<CapabilitySummary selected=\{skills\} \/>/)
  assert.match(account, /Edit skills \(\$\{skills\.length\}\)/)
  assert.match(account, /<CapabilityPicker selected=\{skills\} onToggle=\{toggleSkill\} collapsible query=\{skillQuery\} \/>/)
  assert.match(account, /const PARENT_SECTION = \{ skills: 'profile' \}/)
  assert.equal(account.match(/<CapabilityPicker /g).length, 1)
  assert.match(account, /navigate\('ProviderProfile', \{ providerId: userId \}\)/)
})
