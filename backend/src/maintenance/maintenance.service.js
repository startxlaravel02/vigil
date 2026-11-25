const { Injectable, Dependencies } = require('@nestjs/common');
const parser = require('cron-parser');
const { DatabaseService } = require('../database/database.service');

const CACHE_MS = 15000;

function isWindowActive(w, now = new Date()) {
  if (w.cron) {
    try {
      const prev = parser.parseExpression(w.cron, { currentDate: now, tz: w.timezone || 'UTC' }).prev().toDate();
      return now.getTime() < prev.getTime() + (w.duration_min || 60) * 60000;
    } catch {
      return false;
    }
  }
  return w.starts_at && w.ends_at && new Date(w.starts_at) <= now && now <= new Date(w.ends_at);
}

@Injectable()
@Dependencies(DatabaseService)
class MaintenanceService {
  constructor(db) {
    this.db = db;
    this.cache = new Map();
  }

  async windowsFor(orgId) {
    const hit = this.cache.get(orgId);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.rows;
    const rows = await this.db.query(
      `SELECT scope_type, scope_id, starts_at, ends_at, cron, duration_min, timezone FROM maintenance_windows
       WHERE org_id = $1 AND (cron IS NOT NULL OR ends_at >= now() - interval '1 minute')`, [orgId]);
    this.cache.set(orgId, { at: Date.now(), rows });
    return rows;
  }

  // Checks keep running during maintenance; results are flagged so uptime excludes them and no alerts are sent
  async isActive(monitor, now = new Date()) {
    const windows = await this.windowsFor(monitor.org_id);
    return windows.some((w) => {
      const hit = (w.scope_type === 'monitor' && w.scope_id === monitor.id)
        || (w.scope_type === 'group' && w.scope_id === monitor.group_id)
        || (w.scope_type === 'project' && w.scope_id === monitor.project_id);
      return hit && isWindowActive(w, now);
    });
  }

  invalidate(orgId) {
    this.cache.delete(orgId);
  }
}

module.exports = { MaintenanceService, isWindowActive };
