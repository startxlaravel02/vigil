const CACHE_MS = 10 * 60 * 1000;
const cache = new Map();

// Mean and standard deviation of the last 7 days, rebuilt from the hourly rollups at most every 10 minutes per monitor
async function baselineStats(db, monitorId, now = Date.now()) {
  const hit = cache.get(monitorId);
  if (hit && now - hit.at < CACHE_MS) return hit.stats;
  const r = await db.one(
    `SELECT sum(checks)::float AS checks, sum(avg_ms * checks) / NULLIF(sum(checks), 0) AS mean,
            sum(checks * (COALESCE(stddev_ms, 0) ^ 2 + 0)) AS within, count(*)::int AS buckets
     FROM rollups_hourly WHERE monitor_id = $1 AND bucket >= now() - interval '7 days' AND avg_ms IS NOT NULL`, [monitorId]);
  let stats = null;
  if (r && r.buckets >= 24 && r.checks >= 100) {
    const between = await db.one(
      `SELECT sum(checks * ((avg_ms - $2) ^ 2)) AS between FROM rollups_hourly WHERE monitor_id = $1 AND bucket >= now() - interval '7 days' AND avg_ms IS NOT NULL`,
      [monitorId, r.mean]);
    stats = { mean: r.mean, sd: Math.sqrt((r.within + (between.between || 0)) / r.checks) };
  }
  if (cache.size > 5000) cache.clear();
  cache.set(monitorId, { at: now, stats });
  return stats;
}

// More than 3 standard deviations above the 7-day mean for 5 checks in a row marks the monitor as degraded
function nextStreak(streak, responseMs, stats) {
  if (!stats || responseMs == null) return 0;
  return responseMs > stats.mean + 3 * Math.max(stats.sd, 1) ? streak + 1 : 0;
}

const isAnomalous = (streak) => streak >= 5;

module.exports = { baselineStats, nextStreak, isAnomalous };
