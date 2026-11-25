const { execFile } = require('child_process');
const { z, host } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { pass, fail, failFromError, round } = require('../common/result');

const schema = z.object({ host, count: z.number().int().min(1).max(10).default(4), maxLossPercent: z.number().min(0).max(100).default(50) });
const isWin = process.platform === 'win32';

function parse(output) {
  const loss = /(\d+(?:\.\d+)?)%\s*(?:packet\s*)?loss/i.exec(output) || /\((\d+)%\s*loss\)/i.exec(output);
  const unix = /=\s*([\d.]+)\/([\d.]+)\/([\d.]+)/.exec(output);
  const win = /Minimum = (\d+)ms, Maximum = (\d+)ms, Average = (\d+)ms/i.exec(output);
  const [min, avg, max] = unix ? [unix[1], unix[2], unix[3]] : win ? [win[1], win[3], win[2]] : [null, null, null];
  return { loss: loss ? Number(loss[1]) : 100, min: min && Number(min), avg: avg && Number(avg), max: max && Number(max) };
}

function pingOnce(address, count, timeoutMs) {
  const args = isWin ? ['-n', String(count), '-w', '2000', address] : ['-c', String(count), '-W', '2', '-i', '0.3', address];
  return new Promise((resolve, reject) => {
    execFile('ping', args, { timeout: timeoutMs, windowsHide: true }, (err, stdout) => {
      if (err && err.code === 'ENOENT') return reject(new Error('The ping command is not available on this server'));
      resolve(stdout || '');
    });
  });
}

// The resolved address is what gets pinged, so the guard result cannot be bypassed by a changing DNS record
async function run(config, ctx) {
  try {
    const [target] = await resolveGuarded(config.host, { allowPrivate: ctx.allowPrivate });
    const out = parse(await pingOnce(target.address, config.count, Math.max(ctx.timeoutMs, config.count * 2500)));
    const fields = { responseMs: out.avg == null ? null : round(out.avg), metrics: { min: out.min, avg: out.avg, max: out.max, loss: out.loss }, details: { address: target.address } };
    if (out.loss >= 100) return fail('No replies received (100% packet loss)', { ...fields, reason: 'connection' });
    if (out.loss > config.maxLossPercent) return fail(`Packet loss ${out.loss}% is above ${config.maxLossPercent}%`, { ...fields, reason: 'connection' });
    return pass({ ...fields, message: `avg ${out.avg} ms, ${out.loss}% loss` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'ping', kind: 'pull', group: 'Servers and databases', label: 'Ping (ICMP)', schema, run,
  secrets: [], defaults: { intervalSec: 60, timeoutMs: 10000 },
};
