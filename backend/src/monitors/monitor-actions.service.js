const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { QueueService } = require('../queue/queue.service');
const { LimitsService } = require('../billing/limits.service');
const { RunnerService } = require('../results/runner.service');
const { MonitorsService } = require('./monitors.service');
const { getCheck, PUSH_TYPES } = require('../checks/registry');
const { notFound, badRequest, validationFailed } = require('../common/errors');
const { internalId } = require('../common/ids');
const { splitSecrets, readSecrets } = require('./monitor-secrets');
const { setPath } = require('../common/path');

const PUSH = new Set(PUSH_TYPES);

@Injectable()
@Dependencies(DatabaseService, AuditService, QueueService, LimitsService, RunnerService, MonitorsService)
class MonitorActionsService {
  constructor(db, audit, queue, limits, runner, monitors) {
    Object.assign(this, { db, audit, queue, limits, runner, monitors });
  }

  async setPaused(auth, publicId, paused) {
    const row = await this.monitors.getRow(auth, publicId);
    await this.db.query('UPDATE monitors SET paused = $2, next_run_at = CASE WHEN $2 OR $3 THEN NULL ELSE now() END WHERE id = $1', [row.id, paused, PUSH.has(row.type)]);
    await this.audit.log(auth, paused ? 'monitor.pause' : 'monitor.resume', 'monitor', publicId, { name: row.name });
    return this.monitors.get(auth, publicId);
  }

  async checkNow(auth, publicId) {
    const row = await this.monitors.getRow(auth, publicId);
    if (PUSH.has(row.type)) throw badRequest('Push monitors cannot be checked on demand');
    const links = await this.db.query('SELECT ml.location_id, l.kind, l.code FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id WHERE ml.monitor_id = $1', [row.id]);
    for (const l of links) {
      await this.queue.send(l.kind === 'probe' ? `probe-check-${l.code}` : 'check', { monitorId: row.id, locationId: l.location_id, manual: true, intervalSec: row.interval_sec });
    }
    return { queued: links.length };
  }

  // Runs an unsaved configuration once. For an existing monitor the masked secrets are filled back in from storage.
  async test(auth, body) {
    const def = getCheck(body.type);
    if (!def || def.kind !== 'pull') throw validationFailed([{ path: 'type', message: 'This monitor type cannot be tested' }]);
    let cfg = body.config;
    if (body.monitorId) {
      const row = await this.monitors.getRow(auth, body.monitorId);
      const { config, secrets } = splitSecrets(body.type, cfg, readSecrets(row.secrets_enc));
      cfg = config;
      for (const [path, value] of Object.entries(secrets)) setPath(cfg, path, value);
    }
    return this.runner.test(body.type, cfg, { timeoutMs: body.timeoutMs || 15000 });
  }

  async resetBaseline(auth, publicId) {
    const row = await this.monitors.getRow(auth, publicId);
    await this.db.query('DELETE FROM baselines WHERE monitor_id = $1', [row.id]);
    await this.audit.log(auth, 'monitor.reset_baseline', 'monitor', publicId);
    return { ok: true };
  }

  async bulk(auth, body) {
    const w = await this.db.query('SELECT id, public_id FROM monitors WHERE org_id = $1 AND public_id = ANY($2::uuid[]) AND is_system = false', [auth.orgId, body.ids]);
    if (!w.length) throw notFound('Monitors');
    const ids = w.map((r) => r.id);
    switch (body.action) {
      case 'pause': await this.db.query('UPDATE monitors SET paused = true, next_run_at = NULL WHERE id = ANY($1)', [ids]); break;
      case 'resume': await this.db.query('UPDATE monitors SET paused = false, next_run_at = CASE WHEN type = ANY($2) THEN NULL ELSE now() END WHERE id = ANY($1)', [ids, [...PUSH]]); break;
      case 'add_tags': await this.db.query('UPDATE monitors SET tags = (SELECT array_agg(DISTINCT t) FROM unnest(tags || $2::text[]) t) WHERE id = ANY($1)', [ids, body.tags || []]); break;
      case 'remove_tags': await this.db.query('UPDATE monitors SET tags = array(SELECT t FROM unnest(tags) t WHERE NOT t = ANY($2)) WHERE id = ANY($1)', [ids, body.tags || []]); break;
      case 'move': {
        const projectId = await internalId(this.db, 'projects', auth.orgId, body.projectId, 'Project');
        await this.db.query('UPDATE monitors SET project_id = $2 WHERE id = ANY($1)', [ids, projectId]);
        break;
      }
      case 'delete':
        await this.db.query('DELETE FROM monitors WHERE id = ANY($1)', [ids]);
        setImmediate(() => this.monitors.purgeResults(ids).catch(() => {}));
        break;
    }
    await this.audit.log(auth, `monitor.bulk_${body.action}`, 'monitor', null, { count: ids.length });
    return { affected: ids.length };
  }
}

module.exports = { MonitorActionsService };
