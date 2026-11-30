// A starting category for a service listing from its title (and description),
// so the website form isn't left on General Rural Help. Only a suggestion: the
// provider picks the category. Rules are checked in order, so "water delivery"
// is Water & Drainage before the general Transport & Delivery rule.

const RULES: [RegExp, string][] = [
  [/\b(water|septic|drain|drainage|trough|bore|tank|pump|culvert|irrigation|well)/i, 'Water & Drainage'],
  [/\b(fenc|gate|post and wire|batten|electric fence)/i, 'Fencing & Gates'],
  [/\b(spray|weed|pest|possum|rabbit|trap|gorse|thistle)/i, 'Spraying & Pest Control'],
  [/\b(hay|bale|baleage|silage|crop|cultivat|feed|sow|drill)/i, 'Cropping, Hay & Feed'],
  [/\b(digger|excavat|earthwork|driveway|gravel|track|grading|bulldoz)/i, 'Earthworks & Driveways'],
  [/\b(tractor|machinery|mower|mechanic|repair|welding|chainsaw)/i, 'Machinery & Repairs'],
  [/\b(shed|roof|building|carpent|paint|yards|maintenance)/i, 'Buildings & Maintenance'],
  [/\b(transport|cartage|delivery|deliver|truck|freight|haul|stock cart)/i, 'Transport & Delivery'],
  [/\b(house.?sit|property check|caretak|holiday)/i, 'Property & House Sitting'],
  [/\b(animal|stock|cattle|sheep|calf|calves|lamb|dog|horse|farm.?sit|shearing|drench)/i, 'Animals & Farm Sitting'],
  [/\b(tree|scrub|vegetation|mulch|hedge|planting|garden|lawn|topping)/i, 'Land & Vegetation'],
]

export function suggestServiceCategory(title: unknown, description: unknown = ''): string | null {
  const titleText = String(title ?? '')
  for (const [pattern, category] of RULES) if (pattern.test(titleText)) return category
  const descriptionText = String(description ?? '')
  for (const [pattern, category] of RULES) if (pattern.test(descriptionText)) return category
  return null
}
