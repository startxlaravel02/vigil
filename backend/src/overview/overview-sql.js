const RANGES = { '24h': '24 hours', '7d': '7 days', '30d': '30 days', '90d': '90 days' };

// Closed hours come from rollups_hourly, the running hour from raw results, so charts are fresh without scanning raw data for long ranges.
// $1 = org id, $2 = project ids (or null), $3 = range start
const SCOPED_HOURLY = `
scoped AS (
  SELECT id, public_id, name, type FROM monitors
  WHERE org_id = $1 AND is_system = false AND paused = false AND ($2::bigint[] IS NULL OR project_id = ANY($2))
),
h AS (
  SELECT r.monitor_id, r.location_id, r.bucket, r.checks, r.failures, r.avg_ms, r.p95_ms, r.reasons
  FROM rollups_hourly r JOIN scoped s ON s.id = r.monitor_id WHERE r.bucket >= $3
  UNION ALL
  SELECT c.monitor_id, c.location_id, date_trunc('hour', c.checked_at), count(*)::int, (count(*) FILTER (WHERE NOT c.ok))::int,
    avg(c.response_ms), percentile_cont(0.95) WITHIN GROUP (ORDER BY c.response_ms), '{}'::jsonb
  FROM check_results c JOIN scoped s ON s.id = c.monitor_id
  WHERE c.checked_at >= GREATEST($3, date_trunc('hour', now()) - interval '1 minute') AND NOT c.in_maintenance AND NOT c.is_confirmation
  GROUP BY 1, 2, 3
)`;

module.exports = { RANGES, SCOPED_HOURLY };
