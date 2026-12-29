type Result<T> = { data: T[] | null; error: unknown }
type Query<T> = { range(from: number, to: number): PromiseLike<Result<T>> }

// Callers order by a stable, unique key after any date ordering. Keep the
// offset independent of deduplication if a new row arrives between requests.
export async function activityPages<T>(query: Query<T>, key = 'id') {
  const data: T[] = []
  const seen = new Set<unknown>()
  try {
    for (let start = 0; ; start += 200) {
      const page = await query.range(start, start + 199)
      if (page.error || !page.data) throw page.error || new Error('Missing activity')
      const before = data.length
      for (const row of page.data) {
        const id = (row as Record<string, unknown>)[key]
        if (id != null && seen.has(id)) continue
        if (id != null) seen.add(id)
        data.push(row)
      }
      if (page.data.length < 200) return {data, error: null}
      if (before === data.length) throw new Error('Activity paging stalled')
    }
  } catch (error) {
    return {data: [] as T[], error: error || true}
  }
}

// Bound UUID lists as well as result pages. A failed batch must not be
// interpreted as zero offers, zero questions or an empty schedule.
export async function activityRelated<T>(ids: string[], query: (batch: string[]) => Query<T>, key = 'id') {
  const data: T[] = []
  const unique = [...new Set(ids)]
  for (let i = 0; i < unique.length; i += 100) {
    const result = await activityPages(query(unique.slice(i, i + 100)), key)
    if (result.error) return result
    data.push(...result.data)
  }
  return {data, error: null}
}
