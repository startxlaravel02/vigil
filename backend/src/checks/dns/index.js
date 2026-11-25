const dns = require('dns');
const net = require('net');
const { performance } = require('perf_hooks');
const { z, host } = require('../common/schemas');
const { isBlockedIp } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round, withTimeout } = require('../common/result');

const TYPES = ['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA', 'SRV', 'CAA'];

const schema = z.object({
  domain: host,
  recordType: z.enum(TYPES).default('A'),
  resolver: z.string().max(45).optional().refine((v) => !v || net.isIP(v), 'Resolver must be an IP address'),
  expected: z.array(z.string().max(500)).max(20).default([]),
  match: z.enum(['all', 'any', 'exact']).default('all'),
});

const flat = {
  MX: (r) => r.map((x) => `${x.priority} ${x.exchange}`),
  TXT: (r) => r.map((x) => x.join('')),
  SOA: (r) => [`${r.nsname} ${r.hostmaster} ${r.serial}`],
  SRV: (r) => r.map((x) => `${x.priority} ${x.weight} ${x.port} ${x.name}`),
  CAA: (r) => r.map((x) => `${x.critical} ${Object.keys(x).find((k) => k !== 'critical')} ${x[Object.keys(x).find((k) => k !== 'critical')]}`),
};

const norm = (v) => String(v).trim().toLowerCase().replace(/\.$/, '');

async function run(config, ctx) {
  try {
    if (config.resolver && !ctx.allowPrivate && isBlockedIp(config.resolver)) return fail('This resolver address is private and not allowed from this location', { reason: 'blocked' });
    const resolver = new dns.promises.Resolver({ timeout: ctx.timeoutMs, tries: 1 });
    if (config.resolver) resolver.setServers([config.resolver]);
    const started = performance.now();
    const raw = await withTimeout(resolver.resolve(config.domain, config.recordType), ctx.timeoutMs, 'DNS query');
    const ms = round(performance.now() - started);
    const answers = (flat[config.recordType] ? flat[config.recordType](raw) : [].concat(raw)).map(String);
    const have = new Set(answers.map(norm));
    const want = config.expected.map(norm);
    const fields = { responseMs: ms, metrics: { resolveMs: ms, answerCount: answers.length }, details: { answers, resolver: config.resolver || 'system' } };
    if (want.length) {
      const missing = want.filter((w) => !have.has(w));
      const extra = [...have].filter((h) => !want.includes(h));
      const bad = config.match === 'all' ? missing.length > 0 : config.match === 'any' ? missing.length === want.length : missing.length || extra.length;
      if (bad) return fail(`Unexpected ${config.recordType} answers. Missing: ${missing.join(', ') || 'none'}${config.match === 'exact' ? `; extra: ${extra.join(', ') || 'none'}` : ''}`, { ...fields, reason: 'assertion' });
    }
    return pass({ ...fields, message: `${answers.length} ${config.recordType} record(s) in ${ms} ms` });
  } catch (err) {
    return failFromError(err, { message: err.code === 'ENODATA' || err.code === 'ENOTFOUND' ? `No ${config.recordType} record found for ${config.domain}` : undefined });
  }
}

module.exports = {
  type: 'dns', kind: 'pull', group: 'Domains and security', label: 'DNS records', schema, run,
  secrets: [], defaults: { intervalSec: 300, timeoutMs: 5000 },
};
