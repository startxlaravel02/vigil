const { JSONPath } = require('jsonpath-plus');
const { z, httpUrl, headers, authSchema, authSecrets, interpolate, lowerKeys } = require('../common/schemas');
const { resolveAuth, reauth } = require('../common/auth-flow');
const { request } = require('../common/http-client');
const { parseJson, bodySnippet } = require('../common/assertions');
const { pass, fail, failFromError, round } = require('../common/result');

const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

const schema = z.object({
  uploadUrl: httpUrl,
  fieldName: z.string().max(60).default('file'),
  extraFields: z.record(z.string().max(500)).default({}),
  headers,
  auth: authSchema,
  image: z.object({ filename: z.string().max(120), mime: z.string().max(80), base64: z.string().max(3000000) }).optional(),
  responseUrlPath: z.string().max(300).default('$.url'),
  baseUrl: httpUrl.optional(),
  deleteUrlTemplate: z.string().max(2000).optional(),
  deleteMethod: z.enum(['DELETE', 'POST']).default('DELETE'),
});

function multipart(field, extra, file) {
  const boundary = `----vigil${Date.now().toString(16)}`;
  const parts = Object.entries(extra).map(([k, v]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${field}"; filename="${file.filename}"\r\nContent-Type: ${file.mime}\r\n\r\n`), file.data, Buffer.from(`\r\n--${boundary}--\r\n`));
  return { body: Buffer.concat(parts), contentType: `multipart/form-data; boundary=${boundary}` };
}

async function run(config, ctx) {
  const file = config.image
    ? { filename: config.image.filename, mime: config.image.mime, data: Buffer.from(config.image.base64, 'base64') }
    : { filename: 'vigil-check.png', mime: 'image/png', data: PNG_1PX };
  const common = { timeoutMs: ctx.timeoutMs, allowPrivate: ctx.allowPrivate };
  const metrics = {};
  let fileUrl;
  try {
    const mp = multipart(config.fieldName, config.extraFields, file);
    const hdrs = { ...lowerKeys(config.headers), 'content-type': mp.contentType };
    const url = await resolveAuth(config.auth, ctx, hdrs, config.uploadUrl);
    let up = await request({ ...common, url, method: 'POST', headers: hdrs, body: mp.body });
    if (up.status === 401 && (await reauth(config.auth, ctx, hdrs))) up = await request({ ...common, url, method: 'POST', headers: hdrs, body: mp.body });
    metrics.uploadMs = up.timings.total;
    if (up.status < 200 || up.status >= 300) return fail(`Upload rejected with status ${up.status}${bodySnippet(up.body)}`, { statusCode: up.status, metrics, reason: 'status', responseMs: metrics.uploadMs });
    const json = parseJson(up.body);
    const returned = json === undefined ? undefined : JSONPath({ path: config.responseUrlPath, json, wrap: true })[0];
    if (typeof returned !== 'string' || !returned) return fail(`Upload response has no URL at ${config.responseUrlPath}`, { statusCode: up.status, metrics, reason: 'assertion', responseMs: metrics.uploadMs });
    fileUrl = new URL(returned, config.baseUrl || config.uploadUrl).toString();

    const got = await request({ ...common, url: fileUrl, headers: lowerKeys(config.headers) });
    metrics.fetchMs = got.timings.total;
    const total = round(metrics.uploadMs + metrics.fetchMs);
    const problem = got.status !== 200 ? `Uploaded file is not served (status ${got.status})`
      : !String(got.headers['content-type'] || '').startsWith(file.mime.split('/')[0]) ? `Wrong content type "${got.headers['content-type']}"`
      : got.size === 0 ? 'Uploaded file is empty' : null;
    if (problem) return fail(problem, { statusCode: got.status, metrics, responseMs: total, reason: 'assertion', details: { fileUrl } });
    // Clean-up failing shouldn't flip an otherwise-successful upload+fetch into a failed check.
    await cleanup(config, ctx, fileUrl, returned, common).catch(() => {});
    return pass({ responseMs: total, statusCode: got.status, metrics: { ...metrics, total, sizeBytes: got.size }, message: `Uploaded and fetched ${got.size} bytes in ${total} ms`, details: { fileUrl } });
  } catch (err) {
    if (fileUrl) await cleanup(config, ctx, fileUrl, fileUrl, common).catch(() => {});
    return failFromError(err, { metrics });
  }
}

async function cleanup(config, ctx, fileUrl, returned, common) {
  if (!config.deleteUrlTemplate) return;
  const id = String(returned).split('/').pop();
  const hdrs = lowerKeys(config.headers);
  const url = await resolveAuth(config.auth, ctx, hdrs, interpolate(config.deleteUrlTemplate, { url: fileUrl, id }));
  await request({ ...common, url, method: config.deleteMethod, headers: hdrs });
}

module.exports = {
  type: 'file_upload', kind: 'pull', group: 'Websites and APIs', label: 'File upload', schema, run,
  secrets: authSecrets(), defaults: { intervalSec: 600, timeoutMs: 30000 },
};
