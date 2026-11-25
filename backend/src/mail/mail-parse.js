const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sanitizeHtml = require('sanitize-html');
const config = require('../config');

const SUBJECT_PREFIX = /^\s*((re|fwd?|aw|sv|antw)\s*(\[\d+\])?\s*:\s*)+/i;
const normalizeSubject = (s) => String(s || '').replace(SUBJECT_PREFIX, '').trim().toLowerCase().slice(0, 200) || '(no subject)';

const toAddr = (a) => ({ name: a.name || '', email: String(a.address || a.email || '').toLowerCase() });
const addressList = (field) => (field?.value || []).map(toAddr).filter((a) => a.email);

const snippetOf = (text) => String(text || '').replace(/\s+/g, ' ').trim().slice(0, 180);

// Mail HTML is untrusted: scripts, forms and remote images are removed. Images with cid: stay so inline attachments still resolve.
function sanitizeMail(html, { allowRemoteImages = false } = {}) {
  return sanitizeHtml(html || '', {
    allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'h1', 'h2', 'span', 'center', 'font', 'u', 's', 'table', 'thead', 'tbody', 'tr', 'td', 'th']),
    allowedAttributes: { a: ['href', 'name', 'target', 'rel'], img: ['src', 'alt', 'width', 'height'], '*': ['style', 'align', 'colspan', 'rowspan', 'dir'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowedSchemesByTag: { img: allowRemoteImages ? ['http', 'https', 'cid', 'data'] : ['cid', 'data'] },
    allowedStyles: { '*': { color: [/^.*$/], 'background-color': [/^.*$/], 'text-align': [/^(left|right|center)$/], 'font-size': [/^[\d.]+(px|em|rem|%)$/], 'font-weight': [/^.*$/] } },
    transformTags: { a: sanitizeHtml.simpleTransform('a', { target: '_blank', rel: 'noopener noreferrer nofollow' }) },
  });
}

function storePath(rel) {
  const abs = path.join(config.mailStoragePath, rel);
  if (!abs.startsWith(config.mailStoragePath)) throw new Error('Invalid storage path');
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  return abs;
}

function saveBody(orgId, accountId, html) {
  if (!html) return null;
  const rel = path.join(String(orgId), String(accountId), `${crypto.randomUUID()}.html`);
  fs.writeFileSync(storePath(rel), html);
  return rel;
}

const readBody = (rel) => (rel ? fs.readFileSync(path.join(config.mailStoragePath, rel), 'utf8') : '');

function saveAttachment(orgId, accountId, filename, buffer) {
  const rel = path.join(String(orgId), String(accountId), 'att', `${crypto.randomUUID()}-${String(filename).replace(/[^\w.-]/g, '_').slice(0, 80)}`);
  fs.writeFileSync(storePath(rel), buffer);
  return rel;
}

const readAttachment = (rel) => fs.readFileSync(path.join(config.mailStoragePath, rel));

module.exports = { normalizeSubject, addressList, snippetOf, sanitizeMail, saveBody, readBody, saveAttachment, readAttachment };
