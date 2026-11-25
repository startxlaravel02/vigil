const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { EventsService } = require('../events/events.service');
const { LimitsService } = require('../billing/limits.service');
const { getCheck, PUSH_TYPES } = require('../checks/registry');
const { Where } = require('../common/sql');
const { offsetResult, limitOffset, orderBy } = require('../common/pagination');
const { internalId } = require('../common/ids');
const { randomToken } = require('../common/crypto');
const { notFound, validationFailed, conflict } = require('../common/errors');
const { logger } = require('../common/logger');
const { validateAndSplit } = require('./config-validation');
const { encryptSecrets, readSecrets } = require('./monitor-secrets');
const { SELECT, toDto } = require('./monitor.dto');
const { loadStats } = require('./monitor-stats');

const PUSH = new Set(PUSH_TYPES);
const SORT = {
  name: 'm.name', createdAt: 'm.created_at', type: 'm.type', interval: 'm.interval_sec', project: 'p.name',
  status: 's.state', lastChecked: 's.last_checked_at',
};
const RESULT_TABLES = ['check_results', 'metric_samples', 'rollups_hourly', 'rollups_daily', 'rum_minutes'];

@Injectable()
@Dependencies(DatabaseService, AuditService, EventsService, LimitsService)
class MonitorsService {
  constructor(db, audit, events, limits) {
    Object.assign(this, { db, audit, events, limits });
  }

  scoped(auth, w) {
    w.add('m.org_id = ?', auth.orgId);
    if (auth.projectScope) w.add('m.project_id = ANY(?::bigint[])', auth.projectScope);
    return w;
  }

  async list(auth, q) {
    const w = this.scoped(auth, new Where());
    w.addIf(q.projectId, 'p.public_id = ?');
    w.addIf(q.groupId, 'g.public_id = ?');
    w.addIf(q.type, 'm.type = ?');
    w.addIf(q.tag, '? = ANY(m.tags)');
    if (q.q) {
      const like = `%${q.q}%`;
      w.add("(m.name ILIKE ? OR m.config->>'url' ILIKE ? OR m.config->>'host' ILIKE ? OR m.config->>'domain' ILIKE ?)", like, like, like, like);
    }
    if (q.status === 'paused') w.add('m.paused = true');
    else if (q.status) w.add('m.paused = false AND s.state = ?', q.status);
    if (q.locationId) w.add('EXISTS (SELECT 1 FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id WHERE ml.monitor_id = m.id AND l.public_id = ?)', q.locationId);
    w.add('m.is_system = false');
    const base = `FROM monitors m JOIN projects p ON p.id = m.project_id LEFT JOIN monitor_groups g ON g.id = m.group_id LEFT JOIN monitor_state s ON s.monitor_id = m.id ${w.sql}`;
    const total = (await this.db.one(`SELECT count(*)::int AS n ${base}`, w.params)).n;
    const rows = await this.db.query(`${SELECT} ${w.sql} ${orderBy(q.sort, SORT, 'name')}, m.id ${limitOffset(q)}`, w.params);
    const stats = await loadStats(this.db, rows.map((r) => r.id));
    return offsetResult(rows.map((r) => toDto(r, stats)), q, total);
  }

  async getRow(auth, publicId) {
    const w = this.scoped(auth, new Where()).add('m.public_id = ?', publicId);
    const row = await this.db.one(`${SELECT} ${w.sql}`, w.params);
    if (!row) throw notFound('Monitor');
    return row;
  }

  async get(auth, publicId) {
    const row = await this.getRow(auth, publicId);
    const stats = await loadStats(this.db, [row.id]);
    return toDto(row, stats);
  }

  async resolveLocations(orgId, publicIds) {
    if (!publicIds || !publicIds.length) {
      const main = await this.db.one("SELECT id FROM locations WHERE code = 'main'");
      return [{ id: main.id, isPrimary: true }];
    }
    const rows = await this.db.query('SELECT id, public_id FROM locations WHERE public_id = ANY($1::uuid[]) AND (org_id IS NULL OR org_id = $2)', [publicIds, orgId]);
    if (rows.length !== new Set(publicIds).size) throw notFound('Location');
    const byPublic = new Map(rows.map((r) => [r.public_id, r.id]));
    return publicIds.map((p, i) => ({ id: byPublic.get(p), isPrimary: i === 0 }));
  }

  async assertParent(orgId, parentPublicId, selfId) {
    if (!parentPublicId) return null;
    const parentId = await internalId(this.db, 'monitors', orgId, parentPublicId, 'Parent monitor');
    let cursor = parentId;
    for (let depth = 0; cursor && depth < 6; depth++) {
      if (cursor === selfId) throw conflict('A monitor cannot depend on itself or on one of its own children');
      cursor = (await this.db.one('SELECT parent_id FROM monitors WHERE id = $1', [cursor]))?.parent_id;
    }
    return parentId;
  }

  async refs(auth, body, projectCurrent) {
    const projectId = body.projectId ? await internalId(this.db, 'projects', auth.orgId, body.projectId, 'Project') : projectCurrent;
    if (auth.projectScope && !auth.projectScope.includes(projectId)) throw notFound('Project');
    const groupId = body.groupId === undefined ? undefined : body.groupId && await internalId(this.db, 'monitor_groups', auth.orgId, body.groupId, 'Group');
    const policyId = body.policyId === undefined ? undefined : body.policyId && await internalId(this.db, 'alert_policies', auth.orgId, body.policyId, 'Alert policy');
    return { projectId, groupId, policyId };
  }

  async create(auth, body) {
    const def = getCheck(body.type);
    const { config, secrets } = validateAndSplit(body.type, body.config);
    await this.limits.assertCan(auth.orgId, 'monitors');
    const isPush = PUSH.has(body.type);
    const intervalSec = body.intervalSec ?? def.defaults.intervalSec;
    if (!isPush) {
      if (intervalSec < (def.minIntervalSec || 30)) throw validationFailed([{ path: 'intervalSec', message: `This monitor type needs an interval of at least ${def.minIntervalSec} seconds` }]);
      await this.limits.assertInterval(auth.orgId, intervalSec);
    }
    const locations = await this.resolveLocations(auth.orgId, body.locationIds);
    await this.limits.assertLocations(auth.orgId, locations.length);
    const refs = await this.refs(auth, body);
    const parentId = await this.assertParent(auth.orgId, body.parentId);
    const project = await this.db.one('SELECT default_policy_id FROM projects WHERE id = $1', [refs.projectId]);

    const row = await this.db.tx(async (tx) => {
      const m = await tx.insertRow('monitors', {
        orgId: auth.orgId, projectId: refs.projectId, groupId: refs.groupId ?? null, type: body.type, name: body.name,
        description: body.description ?? null, tags: body.tags, config, secretsEnc: encryptSecrets(secrets), thresholds: body.thresholds,
        intervalSec, timeoutMs: body.timeoutMs ?? def.defaults.timeoutMs, failureThreshold: body.failureThreshold ?? def.defaults.failureThreshold ?? 2,
        recoveryThreshold: body.recoveryThreshold ?? 1, confirm: body.confirm ?? true, policyId: refs.policyId ?? project.default_policy_id,
        parentId, paused: body.paused ?? false, nextRunAt: isPush ? null : new Date(), secretToken: randomToken(24),
        badgePublic: body.badgePublic ?? false, createdBy: auth.userId ?? null,
      });
      for (const l of locations) await tx.insertRow('monitor_locations', { monitorId: m.id, locationId: l.id, isPrimary: l.isPrimary });
      await tx.insertRow('monitor_state', { monitorId: m.id, orgId: auth.orgId });
      if (body.type === 'heartbeat') await tx.insertRow('heartbeats', { monitorId: m.id });
      return m;
    });
    await this.audit.log(auth, 'monitor.create', 'monitor', row.publicId, { name: body.name, type: body.type });
    this.events.emit(auth.orgId, 'monitor.created', { id: row.publicId, name: body.name, type: body.type });
    return this.get(auth, row.publicId);
  }

  async update(auth, publicId, body) {
    const row = await this.getRow(auth, publicId);
    if (row.is_system && auth.via !== 'staff') throw conflict('System monitors cannot be edited');
    const patch = {};
    if (body.config) {
      const { config, secrets } = validateAndSplit(row.type, body.config, readSecrets(row.secrets_enc));
      Object.assign(patch, { config, secretsEnc: encryptSecrets(secrets) });
    }
    if (body.intervalSec !== undefined && !PUSH.has(row.type)) {
      const def = getCheck(row.type);
      if (body.intervalSec < (def.minIntervalSec || 30)) throw validationFailed([{ path: 'intervalSec', message: `At least ${def.minIntervalSec} seconds for this type` }]);
      if (body.intervalSec !== row.interval_sec) await this.limits.assertInterval(auth.orgId, body.intervalSec);
      patch.intervalSec = body.intervalSec;
      patch.nextRunAt = new Date();
    }
    const refs = await this.refs(auth, body, row.project_id);
    if (body.parentId !== undefined) patch.parentId = await this.assertParent(auth.orgId, body.parentId, row.id);
    Object.assign(patch, {
      name: body.name, description: body.description, tags: body.tags, thresholds: body.thresholds, timeoutMs: body.timeoutMs,
      failureThreshold: body.failureThreshold, recoveryThreshold: body.recoveryThreshold, confirm: body.confirm, badgePublic: body.badgePublic,
      projectId: body.projectId ? refs.projectId : undefined, groupId: refs.groupId, policyId: refs.policyId,
    });
    if (body.paused !== undefined && body.paused !== row.paused) {
      patch.paused = body.paused;
      if (!body.paused && !PUSH.has(row.type)) patch.nextRunAt = new Date();
    }
    await this.db.tx(async (tx) => {
      await tx.updateRow('monitors', { id: row.id }, patch);
      if (body.locationIds) {
        const locations = await this.resolveLocations(auth.orgId, body.locationIds);
        await this.limits.assertLocations(auth.orgId, locations.length);
        await tx.query('DELETE FROM monitor_locations WHERE monitor_id = $1', [row.id]);
        for (const l of locations) await tx.insertRow('monitor_locations', { monitorId: row.id, locationId: l.id, isPrimary: l.isPrimary });
      }
    });
    await this.audit.log(auth, 'monitor.update', 'monitor', publicId, { fields: Object.keys(body) });
    return this.get(auth, publicId);
  }

  async remove(auth, publicId) {
    const row = await this.getRow(auth, publicId);
    if (row.is_system) throw conflict('System monitors cannot be deleted');
    await this.db.query('DELETE FROM monitors WHERE id = $1', [row.id]);
    setImmediate(() => this.purgeResults([row.id]).catch((err) => logger.warn({ err }, 'result cleanup failed')));
    await this.audit.log(auth, 'monitor.delete', 'monitor', publicId, { name: row.name });
    this.events.emit(auth.orgId, 'monitor.deleted', { id: publicId, name: row.name });
    return { ok: true };
  }

  async purgeResults(ids) {
    for (const table of RESULT_TABLES) await this.db.query(`DELETE FROM ${table} WHERE monitor_id = ANY($1)`, [ids]);
  }

  async tags(auth) {
    const rows = await this.db.query('SELECT DISTINCT unnest(tags) AS tag FROM monitors WHERE org_id = $1 ORDER BY tag LIMIT 300', [auth.orgId]);
    return { data: rows.map((r) => r.tag) };
  }
}

module.exports = { MonitorsService };
