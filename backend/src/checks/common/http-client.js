const http = require('http');
const https = require('https');
const { performance } = require('perf_hooks');
const { createLookup } = require('../../common/ssrf-guard');
const { TimeoutError, round } = require('./result');

const MAX_BYTES = 2 * 1024 * 1024;

function once(url, opts) {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const t = { start: performance.now(), lookup: null, connect: null, secure: null, firstByte: null };
    const req = lib.request(url, {
      method: opts.method, headers: opts.headers, agent: false,
      lookup: createLookup({ allowPrivate: opts.allowPrivate }),
      rejectUnauthorized: opts.rejectUnauthorized,
    }, (res) => {
      t.firstByte = performance.now();
      const chunks = [];
      let size = 0;
      res.on('data', (c) => {
        size += c.length;
        if (size <= opts.maxBytes) chunks.push(c);
      });
      res.on('end', () => {
        const end = performance.now();
        const connectedAt = t.secure ?? t.connect ?? t.start;
        resolve({
          status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks), size,
          remoteAddress: res.socket.remoteAddress, protocol: res.socket.getProtocol ? res.socket.getProtocol() : null,
          timings: {
            dns: t.lookup == null ? null : round(t.lookup - t.start),
            connect: t.connect == null ? null : round(t.connect - (t.lookup ?? t.start)),
            tls: t.secure == null ? null : round(t.secure - t.connect),
            ttfb: round(t.firstByte - connectedAt),
            download: round(end - t.firstByte),
            total: round(end - t.start),
          },
        });
      });
      res.on('error', reject);
    });
    req.on('socket', (socket) => {
      socket.on('lookup', () => { t.lookup = performance.now(); });
      socket.on('connect', () => { t.connect = performance.now(); });
      socket.on('secureConnect', () => { t.secure = performance.now(); });
    });
    req.setTimeout(opts.timeoutMs, () => req.destroy(new TimeoutError(opts.timeoutMs, 'request')));
    req.on('error', reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

// Follows redirects by hand so every hop goes through the SSRF-guarded lookup
async function request({
  url, method = 'GET', headers = {}, body, timeoutMs = 10000, followRedirects = true, maxRedirects = 5,
  allowPrivate = false, rejectUnauthorized = true, maxBytes = MAX_BYTES,
}) {
  const started = performance.now();
  let current = new URL(url);
  let currentMethod = method;
  let currentBody = body;
  let hops = 0;
  for (;;) {
    if (!['http:', 'https:'].includes(current.protocol)) throw new Error(`Unsupported protocol ${current.protocol}`);
    const remaining = Math.max(500, timeoutMs - (performance.now() - started));
    const hdrs = { 'user-agent': 'Vigil-Monitor/1.0', accept: '*/*', ...headers };
    if (currentBody != null && hdrs['content-length'] == null) hdrs['content-length'] = Buffer.byteLength(currentBody);
    const res = await once(current, { method: currentMethod, headers: hdrs, body: currentBody, timeoutMs: remaining, allowPrivate, rejectUnauthorized, maxBytes });
    const location = res.headers.location;
    if (followRedirects && res.status >= 300 && res.status < 400 && location) {
      if (++hops > maxRedirects) throw new Error(`Too many redirects (more than ${maxRedirects})`);
      current = new URL(location, current);
      if (res.status === 303 || ((res.status === 301 || res.status === 302) && currentMethod === 'POST')) {
        currentMethod = 'GET';
        currentBody = undefined;
      }
      continue;
    }
    res.redirects = hops;
    res.finalUrl = current.toString();
    res.timings.total = round(performance.now() - started);
    return res;
  }
}

module.exports = { request };
