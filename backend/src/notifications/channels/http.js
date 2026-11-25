const { request } = require('../../checks/common/http-client');
const config = require('../../config');

// Channel URLs are user supplied, so they go through the same SSRF-guarded client as monitors
async function postJson(url, body, headers = {}, timeoutMs = 10000) {
  const res = await request({
    url, method: 'POST', body: JSON.stringify(body), timeoutMs, followRedirects: false, allowPrivate: config.allowPrivateTargets,
    headers: { 'content-type': 'application/json', ...headers },
  });
  if (res.status < 200 || res.status >= 300) throw new Error(`Endpoint answered ${res.status}: ${res.body.toString('utf8').slice(0, 200)}`);
  return res;
}

module.exports = { postJson };
