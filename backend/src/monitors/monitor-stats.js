// 24 hour uptime, average response and sparkline for a page of monitors, read from hourly rollups in one query
async function loadStats(db, ids) {
  const out = new Map();
  if (!ids.length) return (id) => out.get(id) || { uptime24h: null, avgMs24h: null, sparkline: [] };
  const rows = await db.query(
    `SELECT monitor_id, bucket, sum(checks)::int AS checks, sum(failures)::int AS failures,
            sum(avg_ms * checks) / NULLIF(sum(checks) FILTER (WHERE avg_ms IS NOT NULL), 0) AS avg_ms
     FROM rollups_hourly WHERE monitor_id = ANY($1) AND bucket >= date_trunc('hour', now()) - interval '23 hours'
     GROUP BY monitor_id, bucket ORDER BY bucket`, [ids]);
  for (const r of rows) {
    const e = out.get(r.monitor_id) || { checks: 0, failures: 0, weighted: 0, weightedChecks: 0, sparkline: [] };
    e.checks += r.checks;
    e.failures += r.failures;
    if (r.avg_ms != null) { e.weighted += r.avg_ms * r.checks; e.weightedChecks += r.checks; }
    e.sparkline.push(r.avg_ms == null ? null : Math.round(r.avg_ms));
    out.set(r.monitor_id, e);
  }
  return (id) => {
    const e = out.get(id);
    if (!e || !e.checks) return { uptime24h: null, avgMs24h: null, sparkline: [] };
    return {
      uptime24h: Number((((e.checks - e.failures) / e.checks) * 100).toFixed(3)),
      avgMs24h: e.weightedChecks ? Math.round(e.weighted / e.weightedChecks) : null,
      sparkline: e.sparkline,
    };
  };
}

module.exports = { loadStats };
