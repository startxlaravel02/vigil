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

// Lighthouse's dependency chain breaks when loaded inside this process (it runs under
// @babel/register's require-hook, which collides with a transitive dependency's ESM interop —
// see docs/DECISIONS.md). Running it in a plain, un-hooked `node` child process sidesteps that,
// and gives the heavy Chrome+Lighthouse run its own memory/CPU footprint away from whatever else
// the worker is concurrently checking.
function audit(config, timeoutMs) {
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
    child.stdin.write(JSON.stringify({ url: config.url, device: config.device }));
    child.stdin.end();
  });
}

async function run(config, ctx) {
  try {
    await resolveGuarded(new URL(config.url).hostname, { allowPrivate: ctx.allowPrivate });
    const started = Date.now();
    const lhr = await audit(config, Math.max(ctx.timeoutMs, 120000));
    const a = lhr.audits;
    const score = Math.round((lhr.categories.performance.score || 0) * 100);
    const metrics = {
      score, lcpMs: round(a['largest-contentful-paint'].numericValue), cls: round(a['cumulative-layout-shift'].numericValue, 3),
      tbtMs: round(a['total-blocking-time'].numericValue), fcpMs: round(a['first-contentful-paint'].numericValue), speedIndexMs: round(a['speed-index'].numericValue),
    };
    const fields = { responseMs: Math.round(Date.now() - started), metrics, details: { device: config.device, finalUrl: lhr.finalDisplayedUrl } };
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
