// The database hides the other review until publication. An empty result
// cannot tell us whether the other person has submitted anything.
export const reviewVisibility = 'Reviews become public once both people submit or 14 days after completion, whichever comes first.'

export function jobReviewStatus(own: boolean | undefined, received: boolean | undefined) {
  if (own === undefined) return []
  const lines = own ? ['You’ve submitted your review.'] : []
  if (!received) lines.push(reviewVisibility)
  return lines
}

export function receivedReviewTitle(name?: string | null) {
  return name?.trim() ? name.trim() + '’s review of you' : 'Their review of you'
}
