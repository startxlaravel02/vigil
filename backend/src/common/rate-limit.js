const buckets = new Map();

setInterval(() => {
  const now = Date.now();
  for (const [key, b] of buckets) if (b.resetAt < now) buckets.delete(key);
}, 60000).unref();

function hit(key, max, windowSec) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.resetAt < now) {
    b = { count: 0, resetAt: now + windowSec * 1000 };
    buckets.set(key, b);
  }
  b.count += 1;
  return { allowed: b.count <= max, remaining: Math.max(0, max - b.count), resetAt: b.resetAt, limit: max };
}

module.exports = { hit };
