const tls = require('tls');
const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round, withTimeout } = require('../common/result');

const schema = z.object({
  host, port: port.default(443),
  warnDays: z.array(z.number().int().min(1).max(365)).max(8).default([30, 14, 7, 3]),
  failDays: z.number().int().min(0).max(30).default(3),
  checkChain: z.boolean().default(true),
  checkHostname: z.boolean().default(true),
});

const WEAK = new Set(['TLSv1', 'TLSv1.1', 'SSLv3']);

function handshake(address, config, timeoutMs) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const socket = tls.connect({ host: address, port: config.port, servername: config.host, rejectUnauthorized: false, timeout: timeoutMs }, () => {
      const info = {
        cert: socket.getPeerCertificate(true), authorized: socket.authorized, authError: socket.authorizationError,
        protocol: socket.getProtocol(), ms: round(performance.now() - started),
      };
      socket.end();
      resolve(info);
    });
    socket.on('timeout', () => socket.destroy(Object.assign(new Error('TLS handshake timed out'), { code: 'CHECK_TIMEOUT' })));
    socket.on('error', reject);
  });
}

function chainOf(cert) {
  const chain = [];
  const seen = new Set();
  for (let c = cert; c && !seen.has(c.fingerprint256) && chain.length < 6; c = c.issuerCertificate) {
    seen.add(c.fingerprint256);
    chain.push({ subject: c.subject?.CN || c.subject?.O || '', issuer: c.issuer?.CN || c.issuer?.O || '', validTo: c.valid_to });
  }
  return chain;
}

async function run(config, ctx) {
  try {
    const [target] = await resolveGuarded(config.host, { allowPrivate: ctx.allowPrivate });
    const r = await withTimeout(handshake(target.address, config, ctx.timeoutMs), ctx.timeoutMs, 'TLS handshake');
    const validTo = new Date(r.cert.valid_to);
    const daysLeft = Math.floor((validTo - Date.now()) / 86400000);
    const details = {
      issuer: r.cert.issuer?.CN || r.cert.issuer?.O, subject: r.cert.subject?.CN, validFrom: r.cert.valid_from, validTo: validTo.toISOString(),
      protocol: r.protocol, chain: chainOf(r.cert), altNames: r.cert.subjectaltname, warnDays: config.warnDays,
    };
    const fields = { responseMs: r.ms, metrics: { daysLeft, handshakeMs: r.ms }, details };
    if (daysLeft < 0) return fail(`Certificate expired ${-daysLeft} day(s) ago`, { ...fields, reason: 'tls' });
    if (config.checkHostname && tls.checkServerIdentity(config.host, r.cert)) return fail(`Certificate does not match ${config.host}`, { ...fields, reason: 'tls' });
    if (config.checkChain && !r.authorized && r.authError !== 'ERR_TLS_CERT_ALTNAME_INVALID') return fail(`Certificate chain invalid: ${r.authError}`, { ...fields, reason: 'tls' });
    if (WEAK.has(r.protocol)) return fail(`Weak protocol ${r.protocol} in use`, { ...fields, reason: 'tls' });
    if (daysLeft <= config.failDays) return fail(`Certificate expires in ${daysLeft} day(s)`, { ...fields, reason: 'tls' });
    return pass({ ...fields, message: `Valid for ${daysLeft} more day(s), ${r.protocol}` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'ssl', kind: 'pull', group: 'Domains and security', label: 'SSL certificate', schema, run, internal: true,
  secrets: [], defaults: { intervalSec: 3600, timeoutMs: 10000 },
};
