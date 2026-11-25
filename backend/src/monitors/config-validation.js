const { getCheck } = require('../checks/registry');
const { validationFailed } = require('../common/errors');
const { splitSecrets } = require('./monitor-secrets');
const { setPath } = require('../common/path');

function parseConfig(type, config) {
  const def = getCheck(type);
  if (!def || def.internal) throw validationFailed([{ path: 'type', message: `Unknown monitor type "${type}"` }]);
  const result = def.schema.safeParse(config ?? {});
  if (!result.success) {
    throw validationFailed(result.error.issues.map((i) => ({ path: ['config', ...i.path].join('.'), message: i.message })));
  }
  return result.data;
}

// Validates the full config (masked secrets are replaced by the stored ones first) and returns it split into plain config + secrets
function validateAndSplit(type, incoming, previousSecrets = {}) {
  const first = splitSecrets(type, incoming, previousSecrets);
  const merged = JSON.parse(JSON.stringify(first.config));
  for (const [path, value] of Object.entries(first.secrets)) setPath(merged, path, value);
  return splitSecrets(type, parseConfig(type, merged));
}

module.exports = { parseConfig, validateAndSplit };
