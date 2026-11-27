const path = require('path');
const { spawn } = require('child_process');
const { z, httpUrl } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round } = require('../common/result');

const schema = z.object({
  url: httpUrl,
  device: z.enum(['desktop', 'mobile']).default('mobile'),
  runEvery: z.enum(['hour', 'day']).default('day'),
  minScore: z.number().int().min(0).max(100).default(50),
  maxLcpMs: z.number().int().min(100).max(60000).optional(),
});

const RUNNER_PATH = path.join(__dirname, 'runner.js');

// Each run spins up a full headless Chrome — unlike every other check type, several of these
// running at once measurably degrade each other's timing-based metrics through CPU contention
// (confirmed: 5 concurrent runs against the same healthy site scored 100/82/100/100/90 purely from
// contention, not from any real change). Caps how many run at once in this process, independent of
// the worker's own concurrency (which has no per-check-type limit); extra runs simply queue.
const MAX_CONCURRENT = Number(process.env.WEBPAGE_SPEED_CONCURRENCY || 2);
let active = 0;
const waiting = [];
function acquire() {
  if (active < MAX_CONCURRENT) { active += 1; return Promise.resolve(); }
  return new Promise((resolve) => waiting.push(resolve));
}
function release() {
  active -= 1;
  const next = waiting.shift();
  if (next) { active += 1; next(); }
}

// Lighthouse's dependency chain breaks when loaded inside this process (it runs under
// @babel/register's require-hook, which collides with a transitive dependency's ESM interop —
// see docs/DECISIONS.md). Running it in a plain, un-hooked `node` child process sidesteps that,
// and gives the heavy Chrome+Lighthouse run its own memory/CPU footprint away from whatever else
// the worker is concurrently checking.
function spawnAudit(config, timeoutMs, allowPrivate) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [RUNNER_PATH], { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let errOut = '';
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('Lighthouse run timed out')); }, timeoutMs);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { errOut += d; });
    child.on('error', (err) => { clearTimeout(timer); reject(err); });
    child.on('close', (code) => {
      clearTimeout(timer);
      let parsed;
      try { parsed = JSON.parse(out); } catch { parsed = null; }
      if (parsed && parsed.error) return reject(new Error(parsed.error));
      if (parsed && parsed.lhr) return resolve(parsed.lhr);
      reject(new Error(`Lighthouse runner exited with code ${code}${errOut ? `: ${errOut.slice(0, 300)}` : ''}`));
    });
    child.stdin.write(JSON.stringify({ url: config.url, device: config.device, allowPrivate }));
    child.stdin.end();
  });
}

async function audit(config, timeoutMs, allowPrivate) {
  await acquire();
  try {
    return await spawnAudit(config, timeoutMs, allowPrivate);
  } finally {
    release();
  }
}

async function run(config, ctx) {
  try {
    await resolveGuarded(new URL(config.url).hostname, { allowPrivate: ctx.allowPrivate });
    const started = Date.now();
    const lhr = await audit(config, Math.max(ctx.timeoutMs, 120000), ctx.allowPrivate);
    const responseMs = Math.round(Date.now() - started);
    const a = lhr.audits;
    // When the page itself fails to load (bad status code, DNS failure, server not responding,
    // etc.) Lighthouse can't measure anything — every audit comes back with numericValue undefined
    // and score: null, but it does hand us a clear errorMessage. Surface that instead of a
    // "Score 0, LCP null ms" result that hides what actually went wrong.
    const perfError = lhr.categories.performance.score === null
      ? (a['largest-contentful-paint'].errorMessage || lhr.runWarnings[0] || 'Lighthouse could not load the page')
      : null;
    if (perfError) return fail(perfError, { responseMs, reason: 'other', details: { device: config.device, finalUrl: lhr.finalDisplayedUrl } });
    const score = Math.round((lhr.categories.performance.score || 0) * 100);
    const metrics = {
      score, lcpMs: round(a['largest-contentful-paint'].numericValue), cls: round(a['cumulative-layout-shift'].numericValue, 3),
      tbtMs: round(a['total-blocking-time'].numericValue), fcpMs: round(a['first-contentful-paint'].numericValue), speedIndexMs: round(a['speed-index'].numericValue),
    };
    const fields = { responseMs, metrics, details: { device: config.device, finalUrl: lhr.finalDisplayedUrl } };
    if (score < config.minScore) return fail(`Performance score ${score} is below ${config.minScore}`, { ...fields, reason: 'assertion' });
    if (config.maxLcpMs && metrics.lcpMs > config.maxLcpMs) return fail(`LCP ${metrics.lcpMs} ms is above ${config.maxLcpMs} ms`, { ...fields, reason: 'assertion' });
    return pass({ ...fields, message: `Score ${score}, LCP ${metrics.lcpMs} ms` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'webpage_speed', kind: 'pull', group: 'Websites and APIs', label: 'Page speed (Lighthouse)', schema, run,
  secrets: [], defaults: { intervalSec: 86400, timeoutMs: 120000 }, minIntervalSec: 3600,
};
