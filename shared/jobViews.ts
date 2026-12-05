// "Provider views" on a job: a signed-in member other than the requester opened
// an open, public job; once per member per job. record_job_provider_view
// (20261129121000_job_views_any_member.sql) enforces all of this and dedupes;
// the app's job screen calls it on every open. The website used not to call it
// at all, so jobs Pat and Rita worked on the website showed "0 provider views".
// The skips here mirror the database so the website makes no pointless calls.
type ViewJob = { id: string; requester_id: string | null; status: string | null; visibility?: string | null }
type RpcClient = { rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: unknown }> }

export function shouldRecordJobView(job: ViewJob | null | undefined, viewerId: string | null | undefined): boolean {
  if (!job?.id || !viewerId) return false
  if (job.requester_id === viewerId) return false           // the owner
  if (job.status !== 'open') return false
  return (job.visibility ?? 'public') === 'public'          // invite-only jobs never count
}

// Best effort: never blocks or breaks the page.
export async function recordJobView(client: RpcClient, job: ViewJob | null | undefined, viewerId: string | null | undefined): Promise<boolean> {
  if (!shouldRecordJobView(job, viewerId)) return false
  try {
    const { data, error } = await client.rpc('record_job_provider_view', { p_job_id: job!.id })
    return !error && data === true
  } catch {
    return false
  }
}
