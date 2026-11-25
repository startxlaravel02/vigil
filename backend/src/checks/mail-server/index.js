const { performance } = require('perf_hooks');
const { z, host, port } = require('../common/schemas');
const { resolveGuarded } = require('../../common/ssrf-guard');
const { LineClient } = require('../common/line-client');
const { pass, failFromError, round } = require('../common/result');

const DEFAULT_PORTS = { smtp: { none: 25, starttls: 587, tls: 465 }, pop3: { none: 110, starttls: 110, tls: 995 }, imap: { none: 143, starttls: 143, tls: 993 } };

const schema = z.object({
  host, protocol: z.enum(['smtp', 'pop3', 'imap']).default('smtp'), port: port.optional(),
  tlsMode: z.enum(['none', 'starttls', 'tls']).default('starttls'),
  login: z.object({ user: z.string().max(200), pass: z.string().max(500) }).optional(),
});

async function readSmtp(c) {
  const lines = [];
  for (;;) {
    const l = await c.readLine();
    lines.push(l);
    if (/^\d{3} /.test(l) || !/^\d{3}-/.test(l)) return { code: Number(l.slice(0, 3)), lines };
  }
}

async function smtp(c, config) {
  const expect = async (code, what) => {
    const r = await readSmtp(c);
    if (r.code !== code) throw new Error(`${what}: expected ${code}, got "${r.lines[r.lines.length - 1]}"`);
    return r;
  };
  const greeting = await expect(220, 'Greeting');
  c.write('EHLO vigil.monitor');
  await expect(250, 'EHLO');
  if (config.tlsMode === 'starttls') {
    c.write('STARTTLS');
    await expect(220, 'STARTTLS');
    c = await c.upgrade(config.host);
    c.write('EHLO vigil.monitor');
    await expect(250, 'EHLO after STARTTLS');
  }
  if (config.login) {
    c.write(`AUTH PLAIN ${Buffer.from(`\0${config.login.user}\0${config.login.pass}`).toString('base64')}`);
    await expect(235, 'Authentication');
  }
  c.write('QUIT');
  return greeting.lines[0];
}

async function pop3(c, config) {
  const expectOk = async (what) => {
    const l = await c.readLine();
    if (!l.startsWith('+OK')) throw new Error(`${what}: server said "${l}"`);
    return l;
  };
  const greeting = await expectOk('Greeting');
  if (config.tlsMode === 'starttls') {
    c.write('STLS');
    await expectOk('STLS');
    c = await c.upgrade(config.host);
  }
  if (config.login) {
    c.write(`USER ${config.login.user}`);
    await expectOk('USER');
    c.write(`PASS ${config.login.pass}`);
    await expectOk('Login');
  }
  c.write('QUIT');
  return greeting;
}

async function imap(c, config) {
  const tagged = async (tag, what) => {
    for (;;) {
      const l = await c.readLine();
      if (l.startsWith(`${tag} `)) {
        if (!l.startsWith(`${tag} OK`)) throw new Error(`${what}: server said "${l}"`);
        return;
      }
    }
  };
  const greeting = await c.readLine();
  if (!/^\* (OK|PREAUTH)/.test(greeting)) throw new Error(`Greeting: unexpected "${greeting}"`);
  if (config.tlsMode === 'starttls') {
    c.write('a1 STARTTLS');
    await tagged('a1', 'STARTTLS');
    c = await c.upgrade(config.host);
  }
  if (config.login) {
    c.write(`a2 LOGIN "${config.login.user.replace(/(["\\])/g, '\\$1')}" "${config.login.pass.replace(/(["\\])/g, '\\$1')}"`);
    await tagged('a2', 'Login');
  }
  c.write('a3 LOGOUT');
  return greeting;
}

const handlers = { smtp, pop3, imap };

async function run(config, ctx) {
  const started = performance.now();
  let client;
  try {
    const [target] = await resolveGuarded(config.host, { allowPrivate: ctx.allowPrivate });
    const portNumber = config.port || DEFAULT_PORTS[config.protocol][config.tlsMode];
    client = await LineClient.connect({ host: config.host, port: portNumber, tlsMode: config.tlsMode, allowPrivate: ctx.allowPrivate, timeoutMs: ctx.timeoutMs });
    const connectMs = round(performance.now() - started);
    const greetingStart = performance.now();
    const greeting = await handlers[config.protocol](client, config);
    const total = round(performance.now() - started);
    return pass({
      responseMs: total, metrics: { connect: connectMs, greeting: round(performance.now() - greetingStart), total },
      message: `${config.protocol.toUpperCase()} ok${config.login ? ', login accepted' : ''} in ${total} ms`, details: { greeting: String(greeting).slice(0, 200), address: target.address },
    });
  } catch (err) {
    return failFromError(err, { reason: /Authentication|Login|LOGIN/.test(err.message) ? 'assertion' : undefined });
  } finally {
    client?.end();
  }
}

module.exports = {
  type: 'mail_server', kind: 'pull', group: 'Mail', label: 'Mail server', schema, run,
  secrets: ['login.pass'], defaults: { intervalSec: 300, timeoutMs: 15000 },
};
