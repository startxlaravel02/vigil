const net = require('net');
const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { createLookup } = require('../../common/ssrf-guard');
const { pass, failFromError, round, TimeoutError } = require('../common/result');

const schema = z.object({ host, port, send: z.string().max(2000).optional(), expect: z.string().max(500).optional() });

function connect(config, ctx) {
  return new Promise((resolve, reject) => {
    const started = performance.now();
    const socket = net.connect({ host: config.host, port: config.port, lookup: createLookup({ allowPrivate: ctx.allowPrivate }) });
    let connectMs = null;
    let buffer = '';
    const timer = setTimeout(() => socket.destroy(new TimeoutError(ctx.timeoutMs, connectMs == null ? 'connecting' : 'waiting for the banner')), ctx.timeoutMs);
    const done = (fn, value) => { clearTimeout(timer); socket.destroy(); fn(value); };
    socket.on('connect', () => {
      connectMs = round(performance.now() - started);
      if (!config.expect && !config.send) return done(resolve, { connectMs, banner: '' });
      if (config.send) socket.write(config.send.replace(/\\r/g, '\r').replace(/\\n/g, '\n'));
    });
    socket.on('data', (d) => {
      buffer += d.toString('utf8');
      if (!config.expect || buffer.includes(config.expect)) done(resolve, { connectMs, banner: buffer.slice(0, 300) });
    });
    socket.on('error', (err) => done(reject, err));
    socket.on('close', () => done(reject, new Error(connectMs == null ? 'Connection closed' : `Connection closed before the expected text arrived. Received: "${buffer.slice(0, 100)}"`)));
  });
}

async function run(config, ctx) {
  try {
    const r = await connect(config, ctx);
    return pass({ responseMs: r.connectMs, metrics: { connect: r.connectMs }, message: `Port ${config.port} open, connected in ${r.connectMs} ms`, details: { banner: r.banner } });
  } catch (err) {
    return failFromError(err, { reason: /expected text/.test(err.message) ? 'assertion' : undefined });
  }
}

module.exports = {
  type: 'port', kind: 'pull', group: 'Servers and databases', label: 'TCP port', schema, run,
  secrets: [], defaults: { intervalSec: 60, timeoutMs: 8000 },
};
