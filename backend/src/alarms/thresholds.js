const compare = (op, a, b) => {
  switch (op) {
    case '>': return a > b;
    case '>=': return a >= b;
    case '<': return a < b;
    case '<=': return a <= b;
    default: return a === b;
  }
};

function valueOf(row, metric) {
  if (metric === 'responseMs') return row.response_ms;
  if (metric === 'statusCode') return row.status_code;
  const v = row.metrics ? row.metrics[metric] : undefined;
  return typeof v === 'number' ? v : undefined;
}

// rows: newest first, [{ checked_at, response_ms, status_code, metrics }]
function evaluateThreshold(t, rows, now = Date.now()) {
  if (t.mode === 'for_minutes') {
    const since = now - t.n * 60000;
    const window = rows.filter((r) => new Date(r.checked_at).getTime() >= since);
    const oldest = window[window.length - 1];
    const covers = oldest && now - new Date(oldest.checked_at).getTime() >= t.n * 60000 * 0.8;
    const values = window.map((r) => valueOf(r, t.metric));
    return window.length >= 2 && covers && values.every((v) => v !== undefined && compare(t.op, v, t.value));
  }
  const values = rows.slice(0, t.n).map((r) => valueOf(r, t.metric));
  if (values.length < t.n || values.some((v) => v === undefined)) return false;
  if (t.mode === 'avg_n') return compare(t.op, values.reduce((a, b) => a + b, 0) / values.length, t.value);
  return values.every((v) => compare(t.op, v, t.value));
}

// 'down' outranks 'degraded'; null means no threshold is crossed
function worstSeverity(thresholds, rows, now) {
  let worst = null;
  for (const t of thresholds || []) {
    if (!evaluateThreshold(t, rows, now)) continue;
    if (t.severity === 'down') return 'down';
    worst = 'degraded';
  }
  return worst;
}

async function loadRecentRows(tx, monitorId, locationId, limit = 150) {
  return tx.query(
    `SELECT checked_at, response_ms, status_code, details->'metrics' AS metrics FROM check_results
     WHERE monitor_id = $1 AND location_id = $2 AND NOT is_confirmation AND NOT in_maintenance
     ORDER BY checked_at DESC LIMIT ${limit}`, [monitorId, locationId]);
}

module.exports = { evaluateThreshold, worstSeverity, loadRecentRows, compare };
