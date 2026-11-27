// Standalone probe agent: polls the API for checks, runs them from this network and reports the results.
// Usage: VIGIL_URL=https://vigil.example.com VIGIL_PROBE_TOKEN=vgp_... node probe/agent.js
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });
const { getCheck } = require(path.join(__dirname, '..', 'src', 'checks', 'registry'));
const { execute } = require(path.join(__dirname, '..', 'src', 'checks', 'execute'));

const URL_BASE = (process.env.VIGIL_URL || 'http://localhost:4000').replace(/\/$/, '');
const TOKEN = process.env.VIGIL_PROBE_TOKEN;
const CONCURRENCY = Number(process.env.PROBE_CONCURRENCY || 5);
const VERSION = '1.0.0';
const authCaches = new Map();
const authInFlight = new Map();

if (!TOKEN) {
  console.error('VIGIL_PROBE_TOKEN is required');
  process.exit(1);
}

async function api(route, body) {
  const res = await fetch(`${URL_BASE}/api/v1/probe/${route}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${route} answered ${res.status}`);
  return res.json();
}

async function runJob(job) {
  const def = getCheck(job.type);
  const result = await execute(def, job.config, {
    timeoutMs: job.timeoutMs, allowPrivate: job.allowPrivate, monitorId: null, previousMetrics: null, baseline: { get: async () => null, set: async () => {} },
    authCache: {
      get: () => authCaches.get(job.monitorId),
      set: (v) => authCaches.set(job.monitorId, v),
      inFlight: (fn) => {
        if (!authInFlight.has(job.monitorId)) authInFlight.set(job.monitorId, fn().finally(() => authInFlight.delete(job.monitorId)));
        return authInFlight.get(job.monitorId);
      },
    },
  });
  await api('results', { jobId: job.jobId, monitorId: job.monitorId, confirm: job.confirm, result });
}

async function loop() {
  const running = new Set();
  console.log(`[probe] polling ${URL_BASE}`);
  for (;;) {
    let jobs = [];
    try {
      if (running.size < CONCURRENCY) ({ jobs } = await api('jobs/poll', { max: CONCURRENCY - running.size, version: VERSION }));
    } catch (err) {
      console.error(`[probe] ${err.message}`);
      await new Promise((r) => setTimeout(r, 5000));
      continue;
    }
    for (const job of jobs) {
      const p = runJob(job).catch((err) => console.error(`[probe] job failed: ${err.message}`)).finally(() => running.delete(p));
      running.add(p);
    }
    await new Promise((r) => setTimeout(r, jobs.length ? 200 : 1500));
  }
}

loop();
