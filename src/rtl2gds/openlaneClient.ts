export async function submitAndPollOpenLaneJob(
  baseUrl: string,
  payload: {
    readonly verilog: string;
    readonly topModule: string;
    readonly utilization: number;
    readonly aspectRatio: number;
    readonly clockPeriodNs: number;
  },
  onLogs: (logs: string[]) => void,
): Promise<boolean> {
  const base = baseUrl.trim().replace(/\/$/, '');
  const resp = await fetch(`${base}/jobs`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(4000),
  });
  if (!resp.ok) throw new Error(`Backend HTTP ${resp.status}`);
  const data = (await resp.json()) as { jobId: string; status: string };
  onLogs([`Queued OpenLane job ${data.jobId} (${data.status}). Polling logs...`]);

  for (let i = 0; i < 40; i++) {
    await new Promise((res) => setTimeout(res, 1500));
    const r = await fetch(`${base}/jobs/${encodeURIComponent(data.jobId)}`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) break;
    const job = (await r.json()) as { status: string; logs?: string[]; error?: string };
    if (job.logs && job.logs.length > 0) onLogs(job.logs);
    if (job.status === 'completed') return true;
    if (job.status === 'failed') throw new Error(job.error ?? 'OpenLane job failed');
  }
  return false;
}
