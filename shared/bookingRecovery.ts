// Store just the opaque request id. Always read terms from the member's booking.
export function bookingRequestKey(member: string, service: string) {
  return 'rc.booking.pending.' + member + '.' + service
}

export type SavedRequest = {
  id: string
  quantity: number | null
  scheduled_date: string | null
  option_label?: string | null
  status: string
}

export function savedTerms(row: SavedRequest, attempted?: number) {
  const timing = row.scheduled_date === 'asap' ? 'As soon as possible' : row.scheduled_date || 'Flexible'
  const different = attempted != null && Number(row.quantity) !== attempted
  return [
    row.option_label, 'Saved quantity ' + (row.quantity ?? 'unspecified'), timing, row.status.replaceAll('_', ' '),
    different ? 'Your change to ' + attempted + ' was not applied.' : 'Later edits were not applied.',
    'Open the saved request to discuss changes with the provider.',
  ].filter(Boolean).join(' · ')
}
