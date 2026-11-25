const { z, httpUrl } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, withTimeout, round } = require('../common/result');

const schema = z.object({
  url: httpUrl,
  device: z.enum(['desktop', 'mobile']).default('mobile'),
  runEvery: z.enum(['hour', 'day']).default('day'),
  minScore: z.number().int().min(0).max(100).default(50),
  maxLcpMs: z.number().int().min(100).max(60000).optional(),
});

async function loadTools() {
  try {
    const [chromeLauncher, lh] = await Promise.all([import('chrome-launcher'), import('lighthouse')]);
    return { chromeLauncher, lighthouse: lh.default };
  } catch {
    throw new Error('Lighthouse is not installed on this server. Run "npm install lighthouse chrome-launcher" in the backend folder and make sure Chrome is installed.');
  }
}

async function audit(config) {
  const { chromeLauncher, lighthouse } = await loadTools();
  let chrome;
  try {
    chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
  } catch {
    throw new Error('Chrome could not be started. Install Google Chrome or Chromium on this server.');
  }
  try {
    const flags = { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance'] };
    const lhConfig = config.device === 'desktop' ? (await import('lighthouse/core/config/desktop-config.js')).default : undefined;
    const run = await lighthouse(config.url, flags, lhConfig);
    return run.lhr;
  } finally {
    await chrome.kill();
  }
}

async function run(config, ctx) {
  try {
    await resolveGuarded(new URL(config.url).hostname, { allowPrivate: ctx.allowPrivate });
    const started = Date.now();
    const lhr = await withTimeout(audit(config), Math.max(ctx.timeoutMs, 120000), 'Lighthouse run');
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
