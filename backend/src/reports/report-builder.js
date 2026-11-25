const { escapeHtml } = require('../platform/email-layout');

const PERIODS = { day: 1, week: 7, month: 30, quarter: 90 };

function periodRange(period, from, to) {
  if (from && to) return { from: new Date(from), to: new Date(to) };
  const end = new Date();
  return { from: new Date(end.getTime() - (PERIODS[period] || 7) * 86400000), to: end };
}

const fmt = (n, d = 1) => (n === null || n === undefined ? '' : Number(n).toFixed(d));

async function buildReport(db, orgId, { projectIds, from, to }) {
  const rows = await db.query(
    `WITH scoped AS (SELECT id, public_id, name, type FROM monitors WHERE org_id = $1 AND is_system = false AND ($2::bigint[] IS NULL OR project_id = ANY($2))),
     r AS (
       SELECT monitor_id, sum(checks)::float AS checks, sum(failures)::float AS failures, sum(avg_ms * checks) / NULLIF(sum(checks), 0) AS avg_ms, max(p95_ms) AS p95_ms
       FROM (SELECT * FROM rollups_hourly WHERE bucket >= $3 AND bucket < $4
             UNION ALL SELECT monitor_id, location_id, date_trunc('hour', checked_at), count(*)::int, (count(*) FILTER (WHERE NOT ok))::int, avg(response_ms), NULL, NULL,
               percentile_cont(0.95) WITHIN GROUP (ORDER BY response_ms), NULL, '{}'::jsonb
               FROM check_results WHERE checked_at >= GREATEST($3, date_trunc('hour', now())) AND checked_at < $4 AND NOT in_maintenance AND NOT is_confirmation GROUP BY 1, 2, 3) h
       GROUP BY monitor_id
     ),
     inc AS (SELECT monitor_id, count(*)::int AS incidents, coalesce(sum(duration_sec), 0)::int AS downtime FROM incidents WHERE started_at >= $3 AND started_at < $4 AND NOT suppressed GROUP BY 1)
     SELECT s.public_id AS id, s.name, s.type, r.checks, r.failures, r.avg_ms, r.p95_ms, coalesce(inc.incidents, 0) AS incidents, coalesce(inc.downtime, 0) AS downtime_sec
     FROM scoped s LEFT JOIN r ON r.monitor_id = s.id LEFT JOIN inc ON inc.monitor_id = s.id ORDER BY s.name`, [orgId, projectIds, from, to]);
  const monitors = rows.map((m) => ({
    id: m.id, name: m.name, type: m.type, checks: m.checks || 0, uptime: m.checks ? +(100 * (1 - m.failures / m.checks)).toFixed(3) : null,
    avgMs: m.avg_ms, p95Ms: m.p95_ms, incidents: m.incidents, downtimeSec: m.downtime_sec,
  }));
  const withData = monitors.filter((m) => m.uptime !== null);
  return {
    from, to, monitors,
    totals: {
      monitors: monitors.length, incidents: monitors.reduce((a, m) => a + m.incidents, 0), downtimeSec: monitors.reduce((a, m) => a + m.downtimeSec, 0),
      uptime: withData.length ? +(withData.reduce((a, m) => a + m.uptime, 0) / withData.length).toFixed(3) : null,
    },
  };
}

function toCsv(report) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [['Monitor', 'Type', 'Checks', 'Uptime %', 'Avg ms', 'P95 ms', 'Incidents', 'Downtime sec'].map(esc).join(',')];
  for (const m of report.monitors) lines.push([m.name, m.type, m.checks, fmt(m.uptime, 3), fmt(m.avgMs), fmt(m.p95Ms), m.incidents, m.downtimeSec].map(esc).join(','));
  return lines.join('\n');
}

const duration = (s) => (s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`);

function toHtml(report, title = 'Uptime report') {
  const rows = report.monitors.map((m) => `<tr><td>${escapeHtml(m.name)}</td><td>${escapeHtml(m.type)}</td><td class="n">${m.uptime === null ? '–' : `${m.uptime}%`}</td>
    <td class="n">${m.avgMs == null ? '–' : `${fmt(m.avgMs, 0)} ms`}</td><td class="n">${m.p95Ms == null ? '–' : `${fmt(m.p95Ms, 0)} ms`}</td><td class="n">${m.incidents}</td><td class="n">${duration(m.downtimeSec)}</td></tr>`).join('');
  const t = report.totals;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
body{font:14px/1.5 Inter,Segoe UI,Arial,sans-serif;color:#101828;margin:32px}h1{font-size:22px;margin:0 0 4px}.muted{color:#667085}
.kpis{display:flex;gap:24px;margin:20px 0}.kpis div{border:1px solid #e4e7ec;border-radius:8px;padding:10px 16px}.kpis b{display:block;font-size:20px}
table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #e4e7ec;padding:7px 10px;text-align:left}th{font-size:12px;color:#667085;text-transform:uppercase}.n{text-align:right;font-variant-numeric:tabular-nums}
@media print{body{margin:12mm}}</style></head><body><h1>${escapeHtml(title)}</h1>
<div class="muted">${new Date(report.from).toISOString().slice(0, 10)} – ${new Date(report.to).toISOString().slice(0, 10)}</div>
<div class="kpis"><div><b>${t.uptime === null ? '–' : `${t.uptime}%`}</b>Average uptime</div><div><b>${t.incidents}</b>Incidents</div><div><b>${duration(t.downtimeSec)}</b>Total downtime</div><div><b>${t.monitors}</b>Monitors</div></div>
<table><thead><tr><th>Monitor</th><th>Type</th><th class="n">Uptime</th><th class="n">Avg</th><th class="n">P95</th><th class="n">Incidents</th><th class="n">Downtime</th></tr></thead><tbody>${rows}</tbody></table></body></html>`;
}

module.exports = { buildReport, toCsv, toHtml, periodRange, PERIODS, duration };
