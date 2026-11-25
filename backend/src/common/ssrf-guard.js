const dns = require('dns');
const net = require('net');

const blocked = new net.BlockList();
[
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 4], ['240.0.0.0', 4],
].forEach(([addr, prefix]) => blocked.addSubnet(addr, prefix, 'ipv4'));
[['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]].forEach(([addr, prefix]) => blocked.addSubnet(addr, prefix, 'ipv6'));

class SsrfError extends Error {
  constructor(host) {
    super(`Target ${host} resolves to a private or reserved address and is not allowed from this location`);
    this.code = 'SSRF_BLOCKED';
  }
}

function isBlockedIp(ip) {
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) return blocked.check(mapped[1], 'ipv4');
  return blocked.check(ip, net.isIPv6(ip) ? 'ipv6' : 'ipv4');
}

async function resolveGuarded(host, { allowPrivate = false, family = 0 } = {}) {
  const addresses = await dns.promises.lookup(host, { all: true, family });
  const usable = allowPrivate ? addresses : addresses.filter((a) => !isBlockedIp(a.address));
  if (!usable.length) throw new SsrfError(host);
  return usable;
}

// Drop-in `lookup` for net/tls/http: the socket connects to the exact address that was validated, which defeats DNS rebinding.
function createLookup({ allowPrivate = false } = {}) {
  return (hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'object' && options ? options : {};
    resolveGuarded(hostname, { allowPrivate, family: opts.family || 0 })
      .then((list) => (opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family)))
      .catch((err) => cb(err));
  };
}

module.exports = { SsrfError, isBlockedIp, resolveGuarded, createLookup };
