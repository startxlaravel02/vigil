const HOURLY = `
WITH base AS (
  SELECT monitor_id, location_id, date_trunc('hour', checked_at) AS b, ok, response_ms, fail_reason FROM check_results
  WHERE checked_at >= date_trunc('hour', now()) - make_interval(hours => $1) AND checked_at < date_trunc('hour', now()) AND NOT in_maintenance AND NOT is_confirmation
), agg AS (
  SELECT monitor_id, location_id, b, count(*)::int AS checks, (count(*) FILTER (WHERE NOT ok))::int AS failures, avg(response_ms) AS avg_ms, min(response_ms) AS min_ms,
    max(response_ms) AS max_ms, percentile_cont(0.95) WITHIN GROUP (ORDER BY response_ms) AS p95_ms, stddev_samp(response_ms) AS stddev_ms
  FROM base GROUP BY 1, 2, 3
), rs AS (
  SELECT monitor_id, location_id, b, jsonb_object_agg(fail_reason, n) AS reasons FROM (
    SELECT monitor_id, location_id, b, fail_reason, count(*) AS n FROM base WHERE NOT ok AND fail_reason IS NOT NULL GROUP BY 1, 2, 3, 4) x GROUP BY 1, 2, 3
)
INSERT INTO rollups_hourly (monitor_id, location_id, bucket, checks, failures, avg_ms, min_ms, max_ms, p95_ms, stddev_ms, reasons)
SELECT a.monitor_id, a.location_id, a.b, a.checks, a.failures, a.avg_ms, a.min_ms, a.max_ms, a.p95_ms, a.stddev_ms, coalesce(rs.reasons, '{}')
FROM agg a LEFT JOIN rs ON rs.monitor_id = a.monitor_id AND rs.location_id = a.location_id AND rs.b = a.b
ON CONFLICT (monitor_id, location_id, bucket) DO UPDATE SET checks = EXCLUDED.checks, failures = EXCLUDED.failures, avg_ms = EXCLUDED.avg_ms, min_ms = EXCLUDED.min_ms,
  max_ms = EXCLUDED.max_ms, p95_ms = EXCLUDED.p95_ms, stddev_ms = EXCLUDED.stddev_ms, reasons = EXCLUDED.reasons`;

const DAILY = `
INSERT INTO rollups_daily (monitor_id, location_id, bucket, checks, failures, avg_ms, min_ms, max_ms, p95_ms, stddev_ms, reasons)
SELECT monitor_id, location_id, date_trunc('day', bucket), sum(checks)::int, sum(failures)::int, sum(avg_ms * checks) / NULLIF(sum(checks), 0), min(min_ms), max(max_ms), max(p95_ms), max(stddev_ms), '{}'
FROM rollups_hourly WHERE bucket >= date_trunc('day', now()) - make_interval(days => $1) GROUP BY 1, 2, 3
ON CONFLICT (monitor_id, location_id, bucket) DO UPDATE SET checks = EXCLUDED.checks, failures = EXCLUDED.failures, avg_ms = EXCLUDED.avg_ms, min_ms = EXCLUDED.min_ms,
  max_ms = EXCLUDED.max_ms, p95_ms = EXCLUDED.p95_ms, stddev_ms = EXCLUDED.stddev_ms`;

module.exports = { HOURLY, DAILY };
