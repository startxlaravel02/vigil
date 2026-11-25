const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { OrgsService } = require('./orgs.service');
const { badRequest } = require('../common/errors');

// No secrets, hashes or credentials are exported
const TABLES = {
  projects: 'SELECT public_id AS id, name, slug, created_at FROM projects WHERE org_id = $1 ORDER BY id',
  monitors: `SELECT m.public_id AS id, p.name AS project, m.type, m.name, m.description, m.tags, m.config, m.interval_sec, m.timeout_ms, m.paused, m.created_at
             FROM monitors m JOIN projects p ON p.id = m.project_id WHERE m.org_id = $1 AND m.is_system = false ORDER BY m.id`,
  incidents: `SELECT i.public_id AS id, m.name AS monitor, i.state, i.severity, i.started_at, i.resolved_at, i.duration_sec, i.cause
              FROM incidents i JOIN monitors m ON m.id = i.monitor_id WHERE i.org_id = $1 ORDER BY i.id`,
  channels: 'SELECT public_id AS id, type, name, verified, created_at FROM alert_channels WHERE org_id = $1 ORDER BY id',
  policies: 'SELECT public_id AS id, name, steps, quiet_hours, repeat_minutes, repeat_max FROM alert_policies WHERE org_id = $1 ORDER BY id',
  maintenance: 'SELECT public_id AS id, name, scope_type, starts_at, ends_at, cron, duration_min, timezone FROM maintenance_windows WHERE org_id = $1 ORDER BY id',
  status_pages: 'SELECT public_id AS id, slug, name, description, custom_domain, theme, published FROM status_pages WHERE org_id = $1 ORDER BY id',
  mail_accounts: 'SELECT public_id AS id, provider, email, status, last_sync_at FROM mail_accounts WHERE org_id = $1 ORDER BY id',
  audit_logs: 'SELECT created_at, action, entity_type, entity_id, ip, meta FROM audit_logs WHERE org_id = $1 ORDER BY id DESC LIMIT 50000',
};

const csvCell = (v) => {
  const s = v instanceof Date ? v.toISOString() : typeof v === 'object' && v !== null ? JSON.stringify(v) : v ?? '';
  return `"${String(s).replace(/"/g, '""')}"`;
};

@Injectable()
@Dependencies(DatabaseService, OrgsService)
class ExportService {
  constructor(db, orgs) {
    this.db = db;
    this.orgs = orgs;
  }

  async build(auth, orgPublicId, { format, table }) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId, 'owner');
    if (format === 'csv') {
      if (!TABLES[table]) throw badRequest(`table must be one of: ${Object.keys(TABLES).join(', ')}`);
      const rows = await this.db.query(TABLES[table], [org.id]);
      const head = rows.length ? Object.keys(rows[0]) : [];
      const body = rows.map((r) => head.map((h) => csvCell(r[h])).join(','));
      return { filename: `vigil-${table}.csv`, type: 'text/csv; charset=utf-8', body: [head.join(','), ...body].join('\n') };
    }
    const data = { exportedAt: new Date().toISOString(), organization: { name: org.name, slug: org.slug } };
    for (const [name, sql] of Object.entries(TABLES)) data[name] = await this.db.query(sql, [org.id]);
    return { filename: `vigil-${org.slug}.json`, type: 'application/json', body: JSON.stringify(data, null, 2) };
  }
}

module.exports = { ExportService };
