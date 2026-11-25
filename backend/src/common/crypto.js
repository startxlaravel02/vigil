const crypto = require('crypto');
const config = require('../config');

const { keys, activeKeyId } = config.crypto;

function encrypt(plain) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keys[activeKeyId], iv);
  const data = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
  return ['v1', activeKeyId, iv.toString('base64'), cipher.getAuthTag().toString('base64'), data.toString('base64')].join(':');
}

function decrypt(payload) {
  const [version, keyId, iv, tag, data] = String(payload).split(':');
  if (version !== 'v1' || !keys[keyId]) throw new Error('Unknown encryption key or format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', keys[keyId], Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8');
}

const encryptJson = (value) => encrypt(JSON.stringify(value ?? {}));
const decryptJson = (payload) => (payload ? JSON.parse(decrypt(payload)) : {});

const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
const hmacSha256 = (secret, value) => crypto.createHmac('sha256', secret).update(value).digest('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

module.exports = { encrypt, decrypt, encryptJson, decryptJson, sha256, randomToken, hmacSha256, safeEqual };
