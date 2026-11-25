const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');

const TIMING_KEYS = new Set(['total', 'dns', 'connect', 'tls', 'ttfb']);
const MAX_DETAILS_BYTES = 30000;

function classifyFailure(message = '') {
  const m = message.toLowerCase();
  if (/timed out|timeout|exceeded/.test(m)) return 'timeout';
  if (/status \d{3}|unexpected status|answered \d{3}/.test(m)) return 'status';
  if (/assertion|keyword|expected|not found on the page|missing|does not contain/.test(m)) return 'assertion';
  if (/tls|certificate|ssl|handshake/.test(m)) return 'tls';
  if (/dns|enotfound|lookup failed|no .* record/.test(m)) return 'dns';
  if (/refused|reset|unreachable|closed|connection/.test(m)) return 'connection';
  return 'other';
}

function compactDetails(result) {
  const details = { ...(result.details || {}), metrics: result.metrics || {} };
  return JSON.stringify(details).length > MAX_DETAILS_BYTES ? { truncated: true, metrics: result.metrics || {} } : details;
}

@Injectable()
@Dependencies(DatabaseService)
class ResultsService {
  constructor(db) {
    this.db = db;
  }

  async record(monitor, locationId, result, { checkedAt = new Date(), inMaintenance = false, isConfirmation = false } = {}) {
    const m = result.metrics || {};
    const reason = result.ok ? null : result.reason || classifyFailure(result.message);
    const row = await this.db.one(
      `INSERT INTO check_results (monitor_id, location_id, checked_at, ok, status_code, response_ms, dns_ms, connect_ms, tls_ms, ttfb_ms, message, fail_reason, in_maintenance, is_confirmation, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15) RETURNING id, checked_at`,
      [monitor.id, locationId, checkedAt, result.ok, result.statusCode ?? null, result.responseMs ?? null, m.dns ?? null, m.connect ?? null, m.tls ?? null, m.ttfb ?? null,
        (result.message || '').slice(0, 500), reason, inMaintenance, isConfirmation, JSON.stringify(compactDetails(result))]);
    this.recordSamples(monitor.id, checkedAt, m).catch(() => {});
    return { id: row.id, checkedAt: row.checked_at, reason };
  }

  // Numeric metrics beyond the timing columns feed the type-specific charts (connections, days left, packet loss, ...)
  async recordSamples(monitorId, ts, metrics) {
    const entries = Object.entries(metrics).filter(([k, v]) => !TIMING_KEYS.has(k) && typeof v === 'number' && Number.isFinite(v));
    if (!entries.length) return;
    await this.db.query(
      'INSERT INTO metric_samples (monitor_id, name, ts, value) SELECT $1, n, $2, v FROM unnest($3::text[], $4::float8[]) AS t(n, v)',
      [monitorId, ts, entries.map((e) => e[0]), entries.map((e) => e[1])]);
  }
}

module.exports = { ResultsService, classifyFailure };
