// ssl, domain-expiry and blocklist stay registered (execute()/getCheck() can still run them) but are
// marked `internal` below so they never show up as a selectable monitor type — results/website-enrichment.js
// calls their run() directly as side-checks for the website monitor's Security & Domain tab.
const defs = [
  require('./website'), require('./file-upload'), require('./webpage-speed'), require('./mail-delivery'), require('./mail-server'), require('./ssl'), require('./domain-expiry'), require('./blocklist'),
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
