const net = require('net');
const tls = require('tls');
const { createLookup } = require('../../common/ssrf-guard');
const { TimeoutError } = require('./result');

// Minimal line-oriented client used for the SMTP, POP3 and IMAP greeting and login checks
class LineClient {
  constructor(socket, timeoutMs) {
    this.socket = socket;
    this.timeoutMs = timeoutMs;
    this.buffer = '';
    this.lines = [];
    this.waiters = [];
    this.error = null;
    socket.on('data', (d) => { this.buffer += d.toString('utf8'); this.pump(); });
    socket.on('error', (e) => this.fail(e));
    socket.on('close', () => this.fail(new Error('Connection closed by server')));
  }

  static connect({ host, port, tlsMode, allowPrivate, timeoutMs }) {
    return new Promise((resolve, reject) => {
      const lookup = createLookup({ allowPrivate });
      const socket = tlsMode === 'tls'
        ? tls.connect({ host, port, lookup, servername: host, rejectUnauthorized: true })
        : net.connect({ host, port, lookup });
      const timer = setTimeout(() => socket.destroy(new TimeoutError(timeoutMs, 'connecting')), timeoutMs);
      socket.once(tlsMode === 'tls' ? 'secureConnect' : 'connect', () => { clearTimeout(timer); resolve(new LineClient(socket, timeoutMs)); });
      socket.once('error', (e) => { clearTimeout(timer); reject(e); });
    });
  }

  pump() {
    let idx;
    while ((idx = this.buffer.indexOf('\n')) >= 0) {
      this.lines.push(this.buffer.slice(0, idx).replace(/\r$/, ''));
      this.buffer = this.buffer.slice(idx + 1);
    }
    while (this.waiters.length && this.lines.length) this.waiters.shift().resolve(this.lines.shift());
  }

  fail(err) {
    this.error = this.error || err;
    while (this.waiters.length) this.waiters.shift().reject(this.error);
  }

  readLine() {
    if (this.lines.length) return Promise.resolve(this.lines.shift());
    if (this.error) return Promise.reject(this.error);
    return new Promise((resolve, reject) => {
      const waiter = { resolve: (v) => { clearTimeout(timer); resolve(v); }, reject: (e) => { clearTimeout(timer); reject(e); } };
      const timer = setTimeout(() => { this.waiters = this.waiters.filter((w) => w !== waiter); reject(new TimeoutError(this.timeoutMs, 'waiting for the server')); }, this.timeoutMs);
      this.waiters.push(waiter);
    });
  }

  write(text) {
    this.socket.write(`${text}\r\n`);
  }

  // Replaces the socket with a TLS-wrapped one after STARTTLS / STLS
  upgrade(servername) {
    return new Promise((resolve, reject) => {
      this.socket.removeAllListeners('data');
      this.socket.removeAllListeners('close');
      const secure = tls.connect({ socket: this.socket, servername, rejectUnauthorized: true }, () => {
        const next = new LineClient(secure, this.timeoutMs);
        resolve(next);
      });
      secure.once('error', reject);
    });
  }

  end() {
    this.socket.destroy();
  }
}

module.exports = { LineClient };
