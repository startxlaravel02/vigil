const net = require('net');
const { z } = require('../common/schemas');
const { pass, fail, failFromError, withTimeout, round } = require('../common/result');

const schema = z.object({
  domain: z.string().trim().toLowerCase().regex(/^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/, 'Enter a domain like example.com'),
  warnDays: z.array(z.number().int().min(1).max(365)).max(8).default([30, 14, 7, 3, 1]),
  failDays: z.number().int().min(0).max(30).default(3),
});

async function rdap(domain, timeoutMs) {
  const res = await fetch(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { signal: AbortSignal.timeout(timeoutMs), headers: { accept: 'application/rdap+json' } });
  if (!res.ok) throw Object.assign(new Error(`RDAP returned ${res.status}`), { rdapStatus: res.status });
  const json = await res.json();
  const expiry = (json.events || []).find((e) => /expiration/i.test(e.eventAction));
  if (!expiry) throw new Error('RDAP response has no expiry date');
  const registered = (json.events || []).find((e) => /^registration$/i.test(e.eventAction));
  const registrar = (json.entities || []).find((e) => (e.roles || []).includes('registrar'));
  const fn = registrar?.vcardArray?.[1]?.find((v) => v[0] === 'fn');
  return { expiresAt: new Date(expiry.eventDate), registeredAt: registered ? new Date(registered.eventDate) : null, registrar: fn ? fn[3] : null, source: 'rdap' };
}

function whoisQuery(server, query, timeoutMs) {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: server, port: 43 });
    let data = '';
    socket.setTimeout(timeoutMs, () => socket.destroy(new Error('WHOIS timed out')));
    socket.on('connect', () => socket.write(`${query}\r\n`));
    socket.on('data', (d) => { data += d; });
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

// WHOIS date formats vary a lot: ISO-8601 with a fractional-second dot ("...19.513Z"), or an older
// registry style using dots as date separators ("2026.02.14"). Try the raw string first — blindly
// swapping every dot for a dash (the old approach) corrupts the ISO fractional-seconds case.
function parseWhoisDate(raw) {
  const direct = new Date(raw);
  if (!Number.isNaN(direct.getTime())) return direct;
  const dotted = new Date(raw.replace(/\./g, '-'));
  return Number.isNaN(dotted.getTime()) ? null : dotted;
}

async function whois(domain, timeoutMs) {
  const iana = await whoisQuery('whois.iana.org', domain.split('.').pop(), timeoutMs);
  const server = /whois:\s*(\S+)/i.exec(iana)?.[1];
  if (!server) throw new Error('No WHOIS server known for this TLD');
  const text = await whoisQuery(server, domain, timeoutMs);
  const m = /(?:Registry Expiry Date|Registrar Registration Expiration Date|Expiration Date|Expiry Date|paid-till|expires)\s*:\s*(.+)/i.exec(text);
  const date = m && parseWhoisDate(m[1].trim());
  if (!date) throw new Error('Could not read the expiry date from WHOIS');
  const c = /(?:Creation Date|Registered on|Registration Date|Domain Registration Date|created)\s*:\s*(.+)/i.exec(text);
  const createdAt = c && parseWhoisDate(c[1].trim());
  return {
    expiresAt: date, registeredAt: createdAt || null,
    registrar: /Registrar:\s*(.+)/i.exec(text)?.[1]?.trim() || null, source: 'whois',
  };
}

async function run(config, ctx) {
  const started = Date.now();
  try {
    let found;
    try {
      found = await withTimeout(rdap(config.domain, ctx.timeoutMs), ctx.timeoutMs, 'RDAP lookup');
    } catch {
      found = await withTimeout(whois(config.domain, ctx.timeoutMs), ctx.timeoutMs, 'WHOIS lookup');
    }
    const daysLeft = Math.floor((found.expiresAt - Date.now()) / 86400000);
    const fields = {
      responseMs: round(Date.now() - started), metrics: { daysLeft },
      details: {
        expiresAt: found.expiresAt.toISOString(), registeredAt: found.registeredAt ? found.registeredAt.toISOString() : null,
        registrar: found.registrar, source: found.source, warnDays: config.warnDays,
      },
    };
    if (daysLeft < 0) return fail(`Domain expired ${-daysLeft} day(s) ago`, fields);
    if (daysLeft <= config.failDays) return fail(`Domain expires in ${daysLeft} day(s)`, fields);
    return pass({ ...fields, message: `Domain valid for ${daysLeft} more day(s)` });
  } catch (err) {
    return failFromError(err, { message: `Expiry lookup failed: ${err.message}` });
  }
}

module.exports = {
  type: 'domain_expiry', kind: 'pull', group: 'Domains and security', label: 'Domain expiry', schema, run, internal: true,
  secrets: [], defaults: { intervalSec: 21600, timeoutMs: 15000, failureThreshold: 3 },
};
