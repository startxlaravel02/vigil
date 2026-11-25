const base = { ok: true, responseMs: null, statusCode: null, message: 'OK', reason: null, metrics: {}, details: {} };

const pass = (fields = {}) => ({ ...base, ...fields });
const fail = (message, fields = {}) => ({ ...base, ok: false, message, reason: fields.reason || 'other', ...fields });

// Maps low-level errors to a readable message and a coarse reason used by the "failure reasons" chart
function describeError(err) {
  const code = err && err.code;
  const msg = (err && err.message) || String(err);
  if (code === 'CHECK_TIMEOUT' || code === 'ETIMEDOUT' || code === 'ESOCKETTIMEDOUT') return { message: `Timed out: ${msg}`, reason: 'timeout' };
  if (code === 'SSRF_BLOCKED') return { message: msg, reason: 'blocked' };
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN' || code === 'ENODATA') return { message: `DNS lookup failed: ${msg}`, reason: 'dns' };
  if (/^(CERT_|DEPTH_ZERO|UNABLE_TO_|SELF_SIGNED|ERR_TLS|ERR_SSL|HOSTNAME_MISMATCH)/.test(code || '') || /certificate|handshake|ssl|tls/i.test(msg)) {
    return { message: `TLS error: ${msg}`, reason: 'tls' };
  }
  if (code === 'ECONNREFUSED' || code === 'ECONNRESET' || code === 'EHOSTUNREACH' || code === 'ENETUNREACH' || code === 'EPIPE') {
    return { message: `Connection failed (${code}): ${msg}`, reason: 'connection' };
  }
  return { message: msg, reason: 'other' };
}

const failFromError = (err, fields = {}) => {
  const d = describeError(err);
  return fail(d.message, { reason: d.reason, ...fields });
};

class TimeoutError extends Error {
  constructor(ms, what = 'operation') {
    super(`${what} exceeded ${ms} ms`);
    this.code = 'CHECK_TIMEOUT';
  }
}

function withTimeout(promise, ms, what) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(new TimeoutError(ms, what)), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

const round = (n, digits = 1) => (n == null || Number.isNaN(n) ? null : Number(n.toFixed(digits)));

module.exports = { pass, fail, failFromError, describeError, TimeoutError, withTimeout, round };
