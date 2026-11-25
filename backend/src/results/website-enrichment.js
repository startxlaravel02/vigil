// Extra, infrequent side-checks that ride along with a "website" monitor's regular checks:
// domain registration/expiry, SSL certificate, and DNS blocklist (spam/malware-source) reputation.
// Each has its own throttle because the underlying lookups are slow and/or rate-limited by third parties.
const sslCheck = require('../checks/ssl');
const domainExpiryCheck = require('../checks/domain-expiry');
const blocklistCheck = require('../checks/blocklist');
const config = require('../config');

const THROTTLE_MS = { domainExpiry: 24 * 3600 * 1000, ssl: 6 * 3600 * 1000, blocklist: 3600 * 1000, safeBrowsing: 3600 * 1000 };
const THREAT_TYPES = ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'];

// A short list of common two-part public suffixes so "sub.example.co.uk" resolves to "example.co.uk", not "co.uk".
const MULTI_PART_TLDS = new Set([
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk', 'co.in', 'co.jp', 'ne.jp', 'co.nz', 'com.au', 'net.au', 'org.au',
  'co.za', 'com.br', 'com.pk', 'org.pk', 'net.pk', 'gov.pk', 'co.id', 'com.sg', 'com.cn', 'com.hk',
]);

function apexDomain(hostname) {
  const parts = hostname.toLowerCase().split('.').filter(Boolean);
  if (parts.length <= 2) return parts.join('.');
  const lastTwo = parts.slice(-2).join('.');
  return MULTI_PART_TLDS.has(lastTwo) ? parts.slice(-3).join('.') : lastTwo;
}

function due(enrichment, key) {
  const at = enrichment?.[key]?.checkedAt;
  return !at || Date.now() - new Date(at).getTime() > THROTTLE_MS[key];
}

const ctx = (timeoutMs) => ({ timeoutMs, allowPrivate: false, monitorId: null, previousMetrics: null, baseline: { get: async () => null, set: async () => {} } });

async function runAspect(def, config, timeoutMs) {
  const parsed = def.schema.safeParse(config);
  if (!parsed.success) return { checkedAt: new Date().toISOString(), ok: false, message: 'Not applicable for this target' };
  try {
    const r = await def.run(parsed.data, ctx(timeoutMs));
    return { checkedAt: new Date().toISOString(), ok: !!r.ok, message: r.message, reason: r.reason || null, metrics: r.metrics || {}, details: r.details || {} };
  } catch (err) {
    return { checkedAt: new Date().toISOString(), ok: false, message: err.message };
  }
}

async function runSafeBrowsing(href, apiKey, timeoutMs) {
  try {
    const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client: { clientId: 'vigil-monitoring', clientVersion: '1.0.0' },
        threatInfo: { threatTypes: THREAT_TYPES, platformTypes: ['ANY_PLATFORM'], threatEntryTypes: ['URL'], threatEntries: [{ url: href }] },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) throw new Error(`Safe Browsing API returned ${res.status}`);
    const matches = ((await res.json()).matches || []).map((m) => m.threatType);
    return {
      checkedAt: new Date().toISOString(), ok: matches.length === 0,
      message: matches.length ? `Flagged by Google Safe Browsing: ${matches.join(', ')}` : 'Not flagged by Google Safe Browsing',
      details: { matches },
    };
  } catch (err) {
    return { checkedAt: new Date().toISOString(), ok: false, message: err.message };
  }
}

// Returns only the aspects that were due and re-checked, or null if nothing was due.
async function enrichWebsite(monitorConfig, currentEnrichment) {
  let url;
  try { url = new URL(monitorConfig.url); } catch { return null; }
  const host = url.hostname;
  const patch = {};
  if (due(currentEnrichment, 'blocklist')) patch.blocklist = await runAspect(blocklistCheck, { target: host }, 8000);
  if (url.protocol === 'https:' && due(currentEnrichment, 'ssl')) patch.ssl = await runAspect(sslCheck, { host, port: Number(url.port) || 443 }, 10000);
  const apex = apexDomain(host);
  if (apex.includes('.') && due(currentEnrichment, 'domainExpiry')) patch.domainExpiry = await runAspect(domainExpiryCheck, { domain: apex }, 15000);
  if (config.safeBrowsingApiKey && due(currentEnrichment, 'safeBrowsing')) patch.safeBrowsing = await runSafeBrowsing(url.href, config.safeBrowsingApiKey, 8000);
  return Object.keys(patch).length ? patch : null;
}

module.exports = { enrichWebsite, apexDomain };
