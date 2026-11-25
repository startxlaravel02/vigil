const defs = [
  require('./website'), require('./rest-api'), require('./rest-transaction'), require('./chatbot'), require('./file-upload'),
  require('./websocket'), require('./webpage-speed'), require('./ssl'), require('./domain-expiry'), require('./dns'),
  require('./defacement'), require('./ping'), require('./port'), require('./mysql'), require('./postgres'),
  require('./mail-server'), require('./mail-delivery'), require('./blocklist'),
  require('./heartbeat'), require('./node-metrics'), require('./server-metrics'), require('./rum'),
  require('./mailbox-sync'),
];

const registry = Object.fromEntries(defs.map((d) => [d.type, d]));
const PUSH_TYPES = defs.filter((d) => d.kind === 'push').map((d) => d.type);
const PULL_TYPES = defs.filter((d) => d.kind === 'pull').map((d) => d.type);

const getCheck = (type) => registry[type] || null;

const schemaCache = new Map();

// The UI renders monitor forms from the same zod schemas the API validates with, so the two can never drift apart
function configSchema(d) {
  if (!schemaCache.has(d.type)) {
    const { zodToJsonSchema } = require('zod-to-json-schema');
    schemaCache.set(d.type, zodToJsonSchema(d.schema, { target: 'jsonSchema7', $refStrategy: 'none' }));
  }
  return schemaCache.get(d.type);
}

const secretPatterns = (d) => [...new Set((d.secrets || []).map((p) => p.replace(/\.\d+\./g, '.*.')))];

const listTypes = () => defs.filter((d) => !d.internal).map((d) => ({
  type: d.type, kind: d.kind, group: d.group, label: d.label, defaults: d.defaults, minIntervalSec: d.minIntervalSec || 30,
  metricNames: d.metricNames || null, secrets: secretPatterns(d), configSchema: configSchema(d), uiTabs: d.uiTabs || null,
}));

module.exports = { registry, getCheck, listTypes, PUSH_TYPES, PULL_TYPES };
