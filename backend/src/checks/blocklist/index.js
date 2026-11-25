const dns = require('dns');
const net = require('net');
const { z } = require('../common/schemas');
const { pass, fail, failFromError, round } = require('../common/result');

const DEFAULT_ZONES = ['zen.spamhaus.org', 'bl.spamcop.net', 'b.barracudacentral.org', 'dnsbl.sorbs.net', 'cbl.abuseat.org', 'psbl.surriel.com'];

const schema = z.object({
  target: z.string().trim().min(3).max(255).regex(/^[A-Za-z0-9.:-]+$/, 'Enter an IP address or domain'),
  zones: z.array(z.string().max(100).regex(/^[a-z0-9.-]+$/i)).min(1).max(30).default(DEFAULT_ZONES),
});

async function toIpv4(target) {
  if (net.isIPv4(target)) return target;
  if (net.isIPv6(target)) throw new Error('IPv6 addresses are not supported by DNS blocklists in this check');
  const [first] = await dns.promises.resolve4(target);
  return first;
}

async function queryZone(reversed, zone, timeoutMs) {
  const resolver = new dns.promises.Resolver({ timeout: timeoutMs, tries: 1 });
  try {
    const answers = await resolver.resolve4(`${reversed}.${zone}`);
    return { zone, listed: true, answer: answers[0] };
  } catch (err) {
    if (err.code === 'ENOTFOUND' || err.code === 'ENODATA') return { zone, listed: false };
    return { zone, listed: false, unknown: err.code || err.message };
  }
}

async function run(config, ctx) {
  const started = Date.now();
  try {
    const ip = await toIpv4(config.target);
    const reversed = ip.split('.').reverse().join('.');
    const results = await Promise.all(config.zones.map((z) => queryZone(reversed, z, Math.min(ctx.timeoutMs, 5000))));
    const listed = results.filter((r) => r.listed);
    const fields = {
      responseMs: round(Date.now() - started), metrics: { zonesChecked: results.length, zonesListing: listed.length },
      details: { ip, results },
    };
    if (listed.length) return fail(`${ip} is listed on ${listed.map((r) => r.zone).join(', ')}`, { ...fields, reason: 'assertion' });
    const unknown = results.filter((r) => r.unknown).length;
    return pass({ ...fields, message: `${ip} is not listed on ${results.length - unknown} zone(s)${unknown ? ` (${unknown} could not be checked)` : ''}` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'blocklist', kind: 'pull', group: 'Mail', label: 'Blocklist (DNSBL)', schema, run, internal: true,
  secrets: [], defaults: { intervalSec: 3600, timeoutMs: 10000 },
};
