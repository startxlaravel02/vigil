// Synthetic but plausible history for the demo workspace: hourly rollups for 30 days, raw results for 24 hours, metric samples and RUM minutes.
const HOUR = 3600000;

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const hourStart = (ms) => Math.floor(ms / HOUR) * HOUR;

// outages: [{ from: hoursAgo, to: hoursAgo, rate }]
function hourlyRows(m, locationId, now, rand) {
  const rows = [];
  const perHour = Math.max(1, Math.min(120, Math.floor(3600 / m.intervalSec)));
  for (let h = 30 * 24; h >= 1; h--) {
    const bucket = new Date(hourStart(now) - h * HOUR);
    const hit = (m.outages || []).find((o) => h <= o.from && h > o.to);
    const failures = hit ? Math.min(perHour, Math.max(1, Math.round(perHour * hit.rate))) : rand() < 0.015 ? 1 : 0;
    const wave = 1 + 0.22 * Math.sin(((bucket.getUTCHours() - 6) / 24) * Math.PI * 2);
    const avg = m.baseMs * wave * (0.9 + rand() * 0.25) * (hit ? 1.8 : 1);
    rows.push({
      monitor_id: m.id, location_id: locationId, bucket: bucket.toISOString(), checks: perHour, failures, avg_ms: +avg.toFixed(1), min_ms: +(avg * 0.6).toFixed(1),
      max_ms: +(avg * (2 + rand())).toFixed(1), p95_ms: +(avg * 1.6).toFixed(1), stddev_ms: +(avg * 0.2).toFixed(1), reasons: failures ? { [hit?.reason || 'timeout']: failures } : {},
    });
  }
  return rows;
}

function rawRows(m, locationId, now, rand) {
  const rows = [];
  for (let i = 24 * 12; i >= 1; i--) {
    const at = new Date(now - i * 300000);
    const hoursAgo = Math.ceil(i / 12);
    const hit = (m.outages || []).find((o) => hoursAgo <= o.from && hoursAgo > o.to);
    const ok = !hit || rand() > hit.rate;
    const ms = m.baseMs * (0.85 + rand() * 0.4) * (hit ? 1.8 : 1);
    rows.push({
      monitor_id: m.id, location_id: locationId, checked_at: at.toISOString(), ok, status_code: m.http ? (ok ? 200 : 503) : null, response_ms: ok ? +ms.toFixed(1) : null,
      dns_ms: m.http ? +(ms * 0.08).toFixed(1) : null, connect_ms: m.http ? +(ms * 0.15).toFixed(1) : null, tls_ms: m.https ? +(ms * 0.2).toFixed(1) : null, ttfb_ms: m.http ? +(ms * 0.55).toFixed(1) : null,
      message: ok ? (m.http ? `HTTP 200 in ${ms.toFixed(0)} ms` : 'OK') : (hit?.message || 'Request timed out'), fail_reason: ok ? null : hit?.reason || 'timeout',
    });
  }
  return rows;
}

function sampleRows(m, now, rand) {
  const rows = [];
  for (let i = 24 * 12; i >= 1; i--) {
    const ts = new Date(now - i * 300000).toISOString();
    const wave = Math.sin((i / 288) * Math.PI * 4);
    for (const [name, base, amp] of m.samples || []) rows.push({ monitor_id: m.id, name, ts, value: +Math.max(0, base + amp * wave + (rand() - 0.5) * amp * 0.6).toFixed(2) });
  }
  return rows;
}

function rumRows(monitorId, now, rand) {
  const pages = [['/', 0.55, 1800], ['/pricing', 0.25, 2100], ['/docs', 0.2, 1500]];
  const rows = [];
  for (let i = 24 * 6; i >= 1; i--) {
    const minute = new Date(Math.floor((now - i * 600000) / 600000) * 600000).toISOString();
    const load = 0.6 + 0.4 * Math.sin(((new Date(minute).getUTCHours() - 8) / 24) * Math.PI * 2);
    for (const [page, share, lcp] of pages) {
      const views = Math.max(1, Math.round(60 * share * load * (0.7 + rand() * 0.6)));
      rows.push({
        monitor_id: monitorId, minute, page, views, lcp_p75: +(lcp * (0.85 + rand() * 0.35)).toFixed(0), cls_p75: +(0.04 + rand() * 0.08).toFixed(3),
        inp_p75: +(120 + rand() * 90).toFixed(0), errors: rand() < 0.12 ? 1 + Math.floor(rand() * 2) : 0,
      });
    }
  }
  return rows;
}

const COLS = {
  rollups_hourly: 'monitor_id bigint, location_id bigint, bucket timestamptz, checks int, failures int, avg_ms float8, min_ms float8, max_ms float8, p95_ms float8, stddev_ms float8, reasons jsonb',
  check_results: 'monitor_id bigint, location_id bigint, checked_at timestamptz, ok boolean, status_code int, response_ms float8, dns_ms float8, connect_ms float8, tls_ms float8, ttfb_ms float8, message text, fail_reason text',
  metric_samples: 'monitor_id bigint, name text, ts timestamptz, value float8',
  rum_minutes: 'monitor_id bigint, minute timestamptz, page text, views int, lcp_p75 float8, cls_p75 float8, inp_p75 float8, errors int',
};

async function bulkInsert(db, table, rows) {
  if (!rows.length) return;
  const cols = COLS[table].split(', ').map((c) => c.split(' ')[0]).join(', ');
  for (let i = 0; i < rows.length; i += 1500) {
    await db.query(`INSERT INTO ${table} (${cols}) SELECT ${cols} FROM jsonb_to_recordset($1::jsonb) AS x(${COLS[table]}) ON CONFLICT DO NOTHING`, [JSON.stringify(rows.slice(i, i + 1500))]);
  }
}

module.exports = { rng, hourlyRows, rawRows, sampleRows, rumRows, bulkInsert };
