import express from 'express';
import cors from 'cors';
import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';

const app = express();
const PORT = Number(process.env.PORT ?? 8080);
const MAX_VERILOG_BYTES = 256 * 1024;
const JOB_TIMEOUT_MS = 120_000;
const MAX_QUEUE = 10;

app.use(cors());
app.use(express.json({ limit: '512kb' }));

const jobs = new Map();
const queue = [];
let activeRunning = false;

async function processQueue() {
  if (activeRunning || queue.length === 0) return;
  activeRunning = true;
  const jobId = queue.shift();
  const job = jobs.get(jobId);
  if (!job) {
    activeRunning = false;
    return processQueue();
  }

  job.status = 'running';
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `ol_${jobId}_`));
  try {
    await fs.writeFile(path.join(workDir, 'design.v'), job.verilog, 'utf8');
    await new Promise((resolve, reject) => {
      const child = spawn(
        'docker',
        [
          'run',
          '--rm',
          '-v',
          `${workDir}:/work`,
          'efabless/openlane:latest',
          'flow.tcl',
          '-design',
          '/work',
        ],
        { timeout: JOB_TIMEOUT_MS },
      );
      child.stdout.on('data', (d) => job.logs.push(String(d)));
      child.stderr.on('data', (d) => job.logs.push(String(d)));
      child.on('error', reject);
      child.on('close', (code) => {
        if (code === 0) resolve(undefined);
        else reject(new Error(`OpenLane exited with code ${code}`));
      });
    });
    job.status = 'completed';
  } catch (err) {
    job.status = 'failed';
    job.error = err instanceof Error ? err.message : String(err);
  } finally {
    activeRunning = false;
    void processQueue();
  }
}

app.get('/health', (_req, res) => {
  res.json({ ok: true, queueLength: queue.length });
});

app.post('/jobs', (req, res) => {
  const { verilog, topModule } = req.body ?? {};
  if (typeof verilog !== 'string' || verilog.length === 0 || verilog.length > MAX_VERILOG_BYTES) {
    res.status(400).json({ error: 'verilog must be a non-empty string <= 256 KB' });
    return;
  }
  if (queue.length >= MAX_QUEUE) {
    res.status(429).json({ error: 'Job queue full; try again later' });
    return;
  }
  const id = `job_${Date.now().toString(36)}`;
  jobs.set(id, { id, topModule: topModule || 'top', verilog, status: 'queued', logs: [] });
  queue.push(id);
  void processQueue();
  res.status(202).json({ jobId: id, status: 'queued' });
});

app.get('/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  res.json({ id: job.id, status: job.status, logs: job.logs, error: job.error });
});

app.listen(PORT, () => {
  console.log(`VLSI Studio Tier-2 OpenLane service listening on :${PORT}`);
});
