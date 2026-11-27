// Runs in its own plain `node` child process (spawned with no `-r`/`--require` flags) because
// @babel/register's require-hook breaks lighthouse's dependency chain under Node 22's
// require(esm) interop (confirmed: `proxy-agent` throws "debug_1.default is not a function"
// when loaded inside the hooked process, works fine stand-alone). Talks over stdin/stdout as one
// JSON line each way so the parent never has to require this file directly.
//
// Chrome's own navigation (redirects, meta-refresh, JS location changes, every sub-resource
// fetch) is NOT covered by the one-time hostname check index.js does before launching Chrome —
// confirmed by testing: calling this script directly against a private address succeeded with a
// full audit and no guard applied at all. So every request Chrome makes during the whole session
// is checked here too, via CDP request interception, using the same private/reserved IP blocklist
// as every other checker (common/ssrf-guard.js's isBlockedIp + DNS lookup).
const dns = require('dns');
const path = require('path');
const { isBlockedIp } = require(path.join(__dirname, '..', '..', 'common', 'ssrf-guard.js'));

const dnsCache = new Map();
async function hostnameBlocked(hostname, allowPrivate) {
  if (allowPrivate) return false;
  if (dnsCache.has(hostname)) return dnsCache.get(hostname);
  let blocked;
  try {
    const addrs = await dns.promises.lookup(hostname, { all: true });
    // If ANY resolved address is blocked, treat the hostname as unsafe — a multi-A-record host
    // mixing public and private addresses is exactly the DNS-rebinding shape the guard exists for.
    blocked = addrs.some((a) => isBlockedIp(a.address));
  } catch {
    blocked = true; // can't resolve it, don't let Chrome try either
  }
  dnsCache.set(hostname, blocked);
  return blocked;
}

// Lighthouse opens its own page/target on this browser; interception has to be wired onto every
// target (existing and future) since we don't control which one it ends up using.
async function guardTarget(target, allowPrivate) {
  const page = await target.page().catch(() => null);
  if (!page) return; // not a page target (e.g. a service worker) — nothing to navigate
  await page.setRequestInterception(true);
  page.on('request', async (req) => {
    let host;
    try { host = new URL(req.url()).hostname; } catch { host = null; }
    const blocked = host ? await hostnameBlocked(host, allowPrivate) : true;
    if (blocked) req.abort('accessdenied').catch(() => {});
    else req.continue().catch(() => {});
  });
}

async function guardNavigation(chrome, allowPrivate) {
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${chrome.port}` });
  await Promise.all(browser.targets().map((t) => guardTarget(t, allowPrivate)));
  browser.on('targetcreated', (t) => guardTarget(t, allowPrivate));
  return browser;
}

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => { input += chunk; });
process.stdin.on('end', async () => {
  let chrome;
  let guardBrowser;
  try {
    const config = JSON.parse(input);
    const [chromeLauncher, lh] = await Promise.all([import('chrome-launcher'), import('lighthouse')]);
    const lighthouse = lh.default;
    try {
      chrome = await chromeLauncher.launch({ chromeFlags: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage'] });
    } catch (err) {
      throw new Error(`Chrome could not be started. Install Google Chrome or Chromium on this server. (${err.message})`);
    }
    try {
      guardBrowser = await guardNavigation(chrome, !!config.allowPrivate);
      const flags = { port: chrome.port, output: 'json', logLevel: 'error', onlyCategories: ['performance'] };
      const lhConfig = config.device === 'desktop' ? (await import('lighthouse/core/config/desktop-config.js')).default : undefined;
      const result = await lighthouse(config.url, flags, lhConfig);
      process.stdout.write(JSON.stringify({ lhr: result.lhr }));
    } finally {
      if (guardBrowser) guardBrowser.disconnect();
      await chrome.kill();
    }
  } catch (err) {
    process.stdout.write(JSON.stringify({ error: err.message }));
  }
});
