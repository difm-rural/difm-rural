import { CATEGORY_CAPABILITIES } from '../../shared/categories'

// Grouping / filtering behind CapabilityPicker and the Profile skills summary.
// Pure (no React) so it can be tested directly.

function normalise(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim()
}

// Every category with the capabilities that match `query` (all of them when
// there's no query), how many in the whole category are selected, and whether
// it starts open: when something in it is selected or a search is active.
// While searching, categories with no match are left out. A query matching the
// category name itself keeps all of that category's capabilities.
export function capabilityGroups(selected = [], query = '', catalogue = CATEGORY_CAPABILITIES) {
  const chosen = new Set(selected)
  const q = normalise(query)
  return Object.entries(catalogue).flatMap(([category, caps]) => {
    const matches = !q || normalise(category).includes(q)
      ? caps
      : caps.filter(cap => normalise(cap).includes(q))
    if (q && matches.length === 0) return []
    const selectedCount = caps.filter(cap => chosen.has(cap)).length
    return [{ category, caps: matches, selectedCount, defaultExpanded: selectedCount > 0 || !!q }]
  })
}

// Only the selected capabilities, grouped by category in taxonomy order.
// Saved skills no longer in the taxonomy are kept under "Other" so they're
// never silently hidden.
export function selectedSkillGroups(selected = [], catalogue = CATEGORY_CAPABILITIES) {
  const chosen = new Set(selected)
  const known = new Set()
  const groups = Object.entries(catalogue).flatMap(([category, caps]) => {
    caps.forEach(cap => known.add(cap))
    const picked = caps.filter(cap => chosen.has(cap))
    return picked.length ? [{ category, caps: picked }] : []
  })
  const other = [...chosen].filter(cap => !known.has(cap))
  return other.length ? [...groups, { category: 'Other', caps: other }] : groups
}

// Open/closed for a category: the person's own toggle wins, else the default.
export function isGroupExpanded(group, overrides = {}) {
  return Object.prototype.hasOwnProperty.call(overrides, group.category)
    ? !!overrides[group.category]
    : group.defaultExpanded
}
