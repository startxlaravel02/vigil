const { encryptJson, decryptJson } = require('../common/crypto');
const { getCheck } = require('../checks/registry');
const { getPath, setPath, deletePath } = require('../common/path');

const MASK = '********';
const clone = (v) => JSON.parse(JSON.stringify(v ?? {}));

const secretPaths = (type) => getCheck(type)?.secrets || [];

// Credentials never live in the plain config column: they are pulled out and stored AES-256-GCM encrypted
function splitSecrets(type, config, previous = {}) {
  const plain = clone(config);
  const secrets = {};
  for (const path of secretPaths(type)) {
    const value = getPath(plain, path);
    if (value === undefined) continue;
    if (value === MASK) { if (previous[path] !== undefined) secrets[path] = previous[path]; } else secrets[path] = value;
    deletePath(plain, path);
  }
  return { config: plain, secrets };
}

function mergeSecrets(config, secretsEnc) {
  const merged = clone(config);
  for (const [path, value] of Object.entries(decryptJson(secretsEnc))) setPath(merged, path, value);
  return merged;
}

function maskSecrets(config, secretsEnc) {
  const masked = clone(config);
  for (const path of Object.keys(decryptJson(secretsEnc))) setPath(masked, path, MASK);
  return masked;
}

const encryptSecrets = (secrets) => (Object.keys(secrets).length ? encryptJson(secrets) : null);
const readSecrets = (secretsEnc) => decryptJson(secretsEnc);

module.exports = { splitSecrets, mergeSecrets, maskSecrets, encryptSecrets, readSecrets, MASK };
