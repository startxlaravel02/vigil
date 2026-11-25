const crypto = require('crypto');
const { parseDocument } = require('htmlparser2');
const { textContent, removeElement, getAttributeValue } = require('domutils');
const { z, httpUrl } = require('../common/schemas');
const { request } = require('../common/http-client');
const { pass, fail, failFromError, round } = require('../common/result');

const schema = z.object({
  url: httpUrl,
  requiredText: z.array(z.string().min(1).max(300)).max(20).default([]),
  forbiddenText: z.array(z.string().min(1).max(300)).max(20).default([]),
  changeThresholdPercent: z.number().min(1).max(100).default(30),
  ignoreSelectors: z.array(z.string().max(100)).max(20).default([]),
});

// Supports tag, #id and .class selectors, which covers the usual "ignore the clock / ad slot" use
function matcher(selector) {
  const s = selector.trim();
  if (s.startsWith('#')) return (el) => getAttributeValue(el, 'id') === s.slice(1);
  if (s.startsWith('.')) return (el) => (getAttributeValue(el, 'class') || '').split(/\s+/).includes(s.slice(1));
  return (el) => el.name === s.toLowerCase();
}

function snapshot(html, ignoreSelectors) {
  const doc = parseDocument(html);
  const all = [];
  const walk = (nodes) => nodes.forEach((n) => { if (n.type === 'tag' || n.type === 'script' || n.type === 'style') { all.push(n); } if (n.children) walk(n.children); });
  walk(doc.children);
  const ignore = ['script', 'style', 'noscript', ...ignoreSelectors].map(matcher);
  const tags = {};
  for (const el of all) {
    if (ignore.some((m) => m(el))) continue;
    tags[el.name] = (tags[el.name] || 0) + 1;
  }
  for (const el of all.filter((e) => ignore.some((m) => m(e)))) removeElement(el);
  const text = textContent(doc).replace(/\s+/g, ' ').trim();
  return { text, tags, hash: crypto.createHash('sha256').update(text).digest('hex') };
}

function bagSimilarity(a, b) {
  const count = (arr) => arr.reduce((m, w) => m.set(w, (m.get(w) || 0) + 1), new Map());
  const wa = count(a);
  const wb = count(b);
  let common = 0;
  for (const [w, n] of wa) common += Math.min(n, wb.get(w) || 0);
  return a.length + b.length === 0 ? 1 : (2 * common) / (a.length + b.length);
}

function tagChange(a, b) {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  let diff = 0;
  let total = 0;
  for (const k of keys) { diff += Math.abs((a[k] || 0) - (b[k] || 0)); total += Math.max(a[k] || 0, b[k] || 0); }
  return total ? (diff / total) * 100 : 0;
}

function wordDiff(before, after) {
  const a = new Set(before.split(' '));
  const b = new Set(after.split(' '));
  return { added: [...b].filter((w) => !a.has(w)).slice(0, 60), removed: [...a].filter((w) => !b.has(w)).slice(0, 60) };
}

async function run(config, ctx) {
  try {
    const res = await request({ url: config.url, timeoutMs: ctx.timeoutMs, allowPrivate: ctx.allowPrivate });
    const fields = { statusCode: res.status, responseMs: res.timings.total, metrics: {}, details: {} };
    if (res.status >= 400) return fail(`Page returned status ${res.status}`, { ...fields, reason: 'status' });
    const now = snapshot(res.body.toString('utf8'), config.ignoreSelectors);
    const lower = now.text.toLowerCase();
    const missing = config.requiredText.filter((t) => !lower.includes(t.toLowerCase()));
    if (missing.length) return fail(`Required text missing: ${missing.join(', ')}`, { ...fields, reason: 'content' });
    const forbidden = config.forbiddenText.filter((t) => lower.includes(t.toLowerCase()));
    if (forbidden.length) return fail(`Forbidden text present: ${forbidden.join(', ')}`, { ...fields, reason: 'content' });

    const base = await ctx.baseline.get();
    if (!base) {
      await ctx.baseline.set({ hash: now.hash, text: now.text, structure: now.tags });
      return pass({ ...fields, metrics: { changePercent: 0 }, message: 'Baseline stored from this first check', details: { baseline: 'created' } });
    }
    const similarity = bagSimilarity(base.text.split(' '), now.text.split(' '));
    const changePercent = round(Math.max((1 - similarity) * 100, tagChange(base.structure || {}, now.tags) / 2), 1);
    const out = { ...fields, metrics: { changePercent }, details: { changePercent, diff: wordDiff(base.text, now.text) } };
    if (changePercent > config.changeThresholdPercent) return fail(`Page changed ${changePercent}% since the baseline (limit ${config.changeThresholdPercent}%)`, { ...out, reason: 'content' });
    return pass({ ...out, message: `Page changed ${changePercent}% since the baseline` });
  } catch (err) {
    return failFromError(err);
  }
}

module.exports = {
  type: 'defacement', kind: 'pull', group: 'Domains and security', label: 'Defacement', schema, run,
  secrets: [], defaults: { intervalSec: 900, timeoutMs: 15000 },
};
