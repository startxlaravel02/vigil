const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { MonitorsService } = require('./monitors.service');
const { decodeCursor, keysetResult } = require('../common/pagination');
const { camelAll, camel } = require('../common/sql');

const DAY = 86400000;

function range(q, defaultMs = DAY) {
  const to = q.to ? new Date(q.to) : new Date();
  const from = q.from ? new Date(q.from) : new Date(to.getTime() - defaultMs);
  return { from, to, span: to - from };
}

function pickSource(q, span) {
  if (q.interval === 'raw' || (q.interval === 'auto' && span <= 3 * DAY)) return 'raw';
  if (q.interval === 'day' || (q.interval === 'auto' && span > 45 * DAY)) return 'rollups_daily';
  return 'rollups_hourly';
}

@Injectable()
@Dependencies(DatabaseService, MonitorsService)
class MonitorDataService {
  constructor(db, monitors) {
    Object.assign(this, { db, monitors });
  }

  async results(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const cur = decodeCursor(q.cursor);
    const params = [m.id, q.limit + 1];
    let where = 'r.monitor_id = $1';
    if (q.ok !== undefined) { params.push(q.ok); where += ` AND r.ok = $${params.length}`; }
    if (q.from) { params.push(q.from); where += ` AND r.checked_at >= $${params.length}`; }
    if (q.to) { params.push(q.to); where += ` AND r.checked_at <= $${params.length}`; }
    if (cur) { params.push(cur.sortValue, cur.id); where += ` AND (r.checked_at, r.id) < ($${params.length - 1}, $${params.length})`; }
    const rows = await this.db.query(
      `SELECT r.id, r.checked_at, r.ok, r.status_code, r.response_ms, r.dns_ms, r.connect_ms, r.tls_ms, r.ttfb_ms, r.message, r.fail_reason, r.in_maintenance, r.is_confirmation, l.name AS location
       FROM check_results r JOIN locations l ON l.id = r.location_id WHERE ${where} ORDER BY r.checked_at DESC, r.id DESC LIMIT $2`, params);
    return keysetResult(camelAll(rows), q.limit, 'checkedAt');
  }

  async resultDetail(auth, publicId, resultId) {
    const m = await this.monitors.getRow(auth, publicId);
    const r = await this.db.one('SELECT * FROM check_results WHERE monitor_id = $1 AND id = $2 ORDER BY checked_at DESC LIMIT 1', [m.id, resultId]);
    return r ? camel(r) : null;
  }

  async stats(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const { from, to } = range(q, 7 * DAY);
    const row = await this.db.one(
      `SELECT count(*)::int AS checks, count(*) FILTER (WHERE NOT ok)::int AS failures, avg(response_ms) AS avg_ms, min(response_ms) AS min_ms, max(response_ms) AS max_ms,
         percentile_cont(0.95) WITHIN GROUP (ORDER BY response_ms) AS p95_ms
       FROM check_results WHERE monitor_id = $1 AND checked_at BETWEEN $2 AND $3 AND NOT in_maintenance AND NOT is_confirmation`, [m.id, from, to]);
    const reasons = await this.db.query(
      `SELECT fail_reason AS reason, count(*)::int AS count FROM check_results WHERE monitor_id = $1 AND checked_at BETWEEN $2 AND $3 AND NOT ok AND NOT in_maintenance
       GROUP BY 1 ORDER BY 2 DESC`, [m.id, from, to]);
    // Left-joined so a location assigned to this monitor shows up even before its first check result exists.
    const byLocation = await this.db.query(
      `SELECT l.name AS location, l.region AS region, count(r.id)::int AS checks, count(r.id) FILTER (WHERE NOT r.ok)::int AS failures, avg(r.response_ms) AS avg_ms
       FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id
       LEFT JOIN check_results r ON r.monitor_id = ml.monitor_id AND r.location_id = ml.location_id AND r.checked_at BETWEEN $2 AND $3 AND NOT r.in_maintenance
       WHERE ml.monitor_id = $1 GROUP BY 1, 2 ORDER BY 1`, [m.id, from, to]);
    return {
      from, to, checks: row.checks, failures: row.failures, uptime: row.checks ? +(100 * (1 - row.failures / row.checks)).toFixed(3) : null,
      avgMs: row.avg_ms, minMs: row.min_ms, maxMs: row.max_ms, p95Ms: row.p95_ms, reasons, locations: camelAll(byLocation),
    };
  }

  async series(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const { from, to, span } = range(q);
    const source = pickSource(q, span);
    if (source === 'raw') {
      const bucketSec = Math.max(30, Math.ceil(span / 1000 / 240 / 30) * 30);
      const rows = await this.db.query(
        `SELECT date_bin(make_interval(secs => $4), checked_at, TIMESTAMPTZ '2000-01-01') AS ts, avg(response_ms) AS avg_ms, max(response_ms) AS max_ms, min(response_ms) AS min_ms,
           count(*)::int AS checks, count(*) FILTER (WHERE NOT ok)::int AS failures, avg(dns_ms) AS dns_ms, avg(connect_ms) AS connect_ms, avg(tls_ms) AS tls_ms, avg(ttfb_ms) AS ttfb_ms
         FROM check_results WHERE monitor_id = $1 AND checked_at BETWEEN $2 AND $3 AND NOT is_confirmation GROUP BY 1 ORDER BY 1`, [m.id, from, to, bucketSec]);
      return { interval: `${bucketSec}s`, data: camelAll(rows) };
    }
    const rows = await this.db.query(
      `SELECT bucket AS ts, sum(checks)::int AS checks, sum(failures)::int AS failures, sum(avg_ms * checks) / NULLIF(sum(checks), 0) AS avg_ms, max(max_ms) AS max_ms, min(min_ms) AS min_ms, max(p95_ms) AS p95_ms
       FROM ${source} WHERE monitor_id = $1 AND bucket BETWEEN $2 AND $3 GROUP BY bucket ORDER BY bucket`, [m.id, from, to]);
    return { interval: source === 'rollups_daily' ? 'day' : 'hour', data: camelAll(rows) };
  }

  async metrics(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const { from, to, span } = range(q);
    const bucketSec = Math.max(30, Math.ceil(span / 1000 / 240 / 30) * 30);
    const rows = await this.db.query(
      `SELECT name, date_bin(make_interval(secs => $4), ts, TIMESTAMPTZ '2000-01-01') AS ts, avg(value) AS value
       FROM metric_samples WHERE monitor_id = $1 AND ts BETWEEN $2 AND $3 GROUP BY 1, 2 ORDER BY 1, 2`, [m.id, from, to, bucketSec]);
    const out = {};
    for (const r of rows) (out[r.name] ||= []).push({ ts: r.ts, value: r.value });
    return { interval: `${bucketSec}s`, data: out };
  }

  async state(auth, publicId) {
    const m = await this.monitors.getRow(auth, publicId);
    const s = await this.db.one('SELECT * FROM monitor_state WHERE monitor_id = $1', [m.id]);
    const open = await this.db.one('SELECT public_id, severity, started_at, cause FROM incidents WHERE monitor_id = $1 AND resolved_at IS NULL ORDER BY started_at DESC LIMIT 1', [m.id]);
    return {
      status: m.paused ? 'paused' : s.state, since: s.since, consecutiveFailures: s.consecutive_failures, flapping: s.flapping, inMaintenance: s.in_maintenance,
      lastCheckedAt: s.last_checked_at, lastMessage: s.last_message, expiryMark: s.expiry_mark, enrichment: s.enrichment || {},
      openIncident: open ? { id: open.public_id, severity: open.severity, startedAt: open.started_at, cause: open.cause } : null,
    };
  }

  async incidents(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const rows = await this.db.query(
      'SELECT public_id AS id, state, severity, started_at, resolved_at, duration_sec, cause FROM incidents WHERE monitor_id = $1 ORDER BY started_at DESC LIMIT $2', [m.id, q.limit || 20]);
    return { data: camelAll(rows) };
  }

  // Per-domain request/duration history for the Webpage Speed monitor's Domain Summary trend
  // charts. Reads straight off the resourceSummary already stored in each check's own `details`
  // JSONB (see checks/webpage-speed/index.js) — no new table, this is a read-only aggregation over
  // data already being recorded for every check.
  async webpageDomainTrend(auth, publicId, q) {
    const m = await this.monitors.getRow(auth, publicId);
    const { from, to } = range(q, DAY);
    const rows = await this.db.query(
      `SELECT r.checked_at AS ts, d.key AS domain, (d.value->>'count')::int AS requests, (d.value->>'durationMs')::numeric AS duration_ms
       FROM check_results r, jsonb_each(r.details -> 'resourceSummary' -> 'byDomain') d
       WHERE r.monitor_id = $1 AND r.checked_at BETWEEN $2 AND $3 AND NOT r.is_confirmation
       ORDER BY r.checked_at`, [m.id, from, to]);
    const out = {};
    for (const r of camelAll(rows)) (out[r.domain] ||= []).push({ ts: r.ts, requests: r.requests, durationMs: r.durationMs });
    return { from, to, data: out };
  }

  async uptimeStrip(auth, publicId, days = 90) {
    const m = await this.monitors.getRow(auth, publicId);
    const rows = await this.db.query(
      `SELECT bucket::date AS day, sum(checks)::int AS checks, sum(failures)::int AS failures FROM rollups_daily WHERE monitor_id = $1 AND bucket >= now() - make_interval(days => $2) GROUP BY 1 ORDER BY 1`, [m.id, days]);
    return { data: camelAll(rows) };
  }
}

module.exports = { MonitorDataService, range, pickSource };
