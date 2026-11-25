const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { EventsService } = require('../events/events.service');
const { QueueService } = require('../queue/queue.service');
const { DispatcherService } = require('../notifications/dispatcher.service');
const { IncidentsService } = require('./incidents.service');
const { nextState } = require('./state-machine');
const { worstSeverity, loadRecentRows } = require('./thresholds');
const { evaluateFlapping } = require('./flapping');
const { baselineStats, nextStreak, isAnomalous } = require('./anomaly');
const { logger } = require('../common/logger');

const EXPIRY_TYPES = new Set(['ssl', 'domain_expiry']);

@Injectable()
@Dependencies(DatabaseService, EventsService, QueueService, DispatcherService, IncidentsService)
class AlarmsService {
  constructor(db, events, queue, dispatcher, incidents) {
    Object.assign(this, { db, events, queue, dispatcher, incidents });
  }

  // Runs after a result is stored. Everything that changes monitor state happens in one transaction holding a lock on the state row.
  async process(monitor, ctx) {
    const effects = [];
    try {
      await this.db.tx((tx) => this.apply(tx, monitor, ctx, effects));
    } catch (err) {
      logger.error({ err, monitorId: monitor.id }, 'alarm engine failed');
      return;
    }
    for (const run of effects) {
      try { await run(); } catch (err) { logger.warn({ err }, 'alarm side effect failed'); }
    }
  }

  async apply(tx, monitor, { result, resultRow, isPrimary, isConfirmation, inMaintenance, locationId }, effects) {
    const prev = await tx.one('SELECT * FROM monitor_state WHERE monitor_id = $1 FOR UPDATE', [monitor.id]);
    if (!prev) return;
    const base = {
      last_result_id: resultRow.id, last_checked_at: resultRow.checkedAt, last_response_ms: result.responseMs ?? null, last_message: (result.message || '').slice(0, 300),
    };
    if (!isPrimary) return this.touchState(tx, monitor, base);
    const cur = { state: prev.state, consecutiveFailures: prev.consecutive_failures, consecutiveSuccesses: prev.consecutive_successes };

    if (inMaintenance) return this.enterMaintenance(tx, monitor, prev, base, effects);

    if (isConfirmation) {
      if (result.ok || prev.state === 'down' || prev.consecutive_failures < 1) return this.touchState(tx, monitor, base);
      return this.transition(tx, monitor, prev, { ...nextState(cur, { ok: false, severity: null, failureThreshold: monitor.failure_threshold, recoveryThreshold: monitor.recovery_threshold, confirmedDown: true }) }, base, result, effects, 0);
    }

    const rows = monitor.thresholds?.length ? await loadRecentRows(tx, monitor.id, locationId) : [];
    const severity = result.ok ? worstSeverity(monitor.thresholds, rows) : null;
    const stats = result.ok && result.responseMs != null && monitor.type !== 'heartbeat' ? await baselineStats(this.db, monitor.id) : null;
    const streak = nextStreak(prev.anomaly_streak, result.ok ? result.responseMs : null, stats);
    const next = nextState(
      prev.state === 'maintenance' ? { ...cur, state: 'up' } : cur,
      { ok: result.ok, severity, anomaly: isAnomalous(streak), failureThreshold: monitor.failure_threshold, recoveryThreshold: monitor.recovery_threshold, confirmedDown: false },
    );
    const cause = this.causeOf(result, severity, isAnomalous(streak), monitor);
    await this.transition(tx, monitor, prev, next, base, result, effects, streak, cause);
    await this.checkExpiry(tx, monitor, prev, result);

    const firstFailure = !result.ok && prev.consecutive_failures === 0 && next.state !== 'down' && monitor.confirm;
    if (firstFailure) effects.push(() => this.requestConfirmation(monitor, locationId));
  }

  causeOf(result, severity, anomaly, monitor) {
    if (!result.ok) return result.message;
    if (severity) return `Threshold crossed: ${monitor.thresholds.filter((t) => t.severity === severity).map((t) => `${t.metric} ${t.op} ${t.value}`).join(', ')}`;
    if (anomaly) return 'Response time is far above its 7-day average';
    return '';
  }

  touchState(tx, monitor, base) {
    return tx.query('UPDATE monitor_state SET last_result_id = $2, last_checked_at = $3, last_response_ms = $4, last_message = $5, updated_at = now() WHERE monitor_id = $1',
      [monitor.id, base.last_result_id, base.last_checked_at, base.last_response_ms, base.last_message]);
  }

  async enterMaintenance(tx, monitor, prev, base, effects) {
    await tx.query(
      `UPDATE monitor_state SET state = 'maintenance', since = CASE WHEN state = 'maintenance' THEN since ELSE now() END, in_maintenance = true,
         consecutive_failures = 0, consecutive_successes = 0, last_result_id = $2, last_checked_at = $3, last_response_ms = $4, last_message = $5, updated_at = now()
       WHERE monitor_id = $1`, [monitor.id, base.last_result_id, base.last_checked_at, base.last_response_ms, base.last_message]);
    if (prev.state !== 'maintenance') effects.push(() => this.emitState(monitor, 'maintenance'));
  }

  async transition(tx, monitor, prev, next, base, result, effects, anomalyStreak, causeOverride) {
    const changed = next.state !== prev.state && !(prev.state === 'pending' && next.state === 'up') && !(prev.state === 'maintenance' && next.state === 'up');
    const now = Date.now();
    const flap = evaluateFlapping(prev.recent_changes || [], now, prev.flapping, changed && prev.state !== 'pending');
    await tx.query(
      `UPDATE monitor_state SET since = CASE WHEN state <> $2 THEN now() ELSE since END, state = $2,
         consecutive_failures = $4, consecutive_successes = $5, last_result_id = $6, last_checked_at = $7, last_response_ms = $8, last_message = $9,
         flapping = $10, recent_changes = $11, anomaly_streak = $12, in_maintenance = false, updated_at = now() WHERE monitor_id = $1 AND $3::boolean IS NOT NULL`,
      [monitor.id, next.state, changed, next.consecutiveFailures, next.consecutiveSuccesses, base.last_result_id, base.last_checked_at, base.last_response_ms,
        base.last_message, flap.flapping, JSON.stringify(flap.changes), anomalyStreak ?? prev.anomaly_streak]);

    if (changed || prev.state === 'maintenance' || prev.state === 'pending') effects.push(() => this.emitState(monitor, next.state));
    const cause = causeOverride || result.message || '';
    const open = await this.incidents.findOpen(tx, monitor.id);

    if (flap.started) {
      if (open) await tx.insertRow('incident_events', { incidentId: open.id, type: 'flapping', body: 'Flapping detected: alerts paused until stable for 10 minutes' });
      await this.dispatcher.scheduleNotice(tx, { monitor, incident: open, kind: 'flapping' });
    }

    if (next.state === 'down' || next.state === 'degraded') {
      if (!changed && !open) return;
      if (!changed && open && (open.severity === next.state)) return;
      const parentIncidentId = next.state === 'down' ? await this.incidents.parentOpenIncident(tx, monitor) : null;
      const { incident, created, escalated } = await this.incidents.open(tx, monitor, {
        severity: next.state, cause, parentIncidentId, trigger: { message: result.message, statusCode: result.statusCode, responseMs: result.responseMs, reason: result.reason },
      });
      if ((created || escalated) && !flap.flapping && !incident.suppressed) await this.dispatcher.scheduleIncident(tx, incident, monitor);
      if (created) effects.push(() => this.events.emit(monitor.org_id, 'incident.opened', { id: incident.public_id, monitor: monitor.name, severity: incident.severity }));
      return;
    }

    if (next.state === 'up' && open && !flap.flapping) {
      const resolved = await this.incidents.resolve(tx, open);
      if (resolved) {
        if (!open.suppressed) await this.dispatcher.scheduleRecovery(tx, { ...open, ...resolved }, monitor);
        effects.push(() => this.events.emit(monitor.org_id, 'incident.resolved', { id: open.public_id, monitor: monitor.name }));
      }
      return;
    }
    if (flap.ended && open && next.state !== 'up') await this.dispatcher.scheduleNotice(tx, { monitor, incident: open, kind: 'reminder' });
  }

  // Certificate and domain expiry alert at fixed day marks and never open incidents by themselves
  async checkExpiry(tx, monitor, prev, result) {
    const daysLeft = result.metrics?.daysLeft;
    if (!EXPIRY_TYPES.has(monitor.type) || typeof daysLeft !== 'number') return;
    const marks = [...new Set([30, 14, 7, 3, 1, ...(result.details?.warnDays || [])])].sort((a, b) => a - b);
    const mark = marks.find((m) => daysLeft <= m) ?? null;
    if (mark === null) {
      if (prev.expiry_mark !== null) await tx.query('UPDATE monitor_state SET expiry_mark = NULL WHERE monitor_id = $1', [monitor.id]);
      return;
    }
    if (prev.expiry_mark !== null && mark >= prev.expiry_mark) return;
    await tx.query('UPDATE monitor_state SET expiry_mark = $2 WHERE monitor_id = $1', [monitor.id, mark]);
    await this.dispatcher.scheduleNotice(tx, { monitor, kind: 'expiry', payload: { daysLeft, mark } });
  }

  async requestConfirmation(monitor, locationId) {
    const other = await this.db.one(
      `SELECT l.id, l.kind, l.code FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id
       WHERE ml.monitor_id = $1 AND ml.location_id <> $2 ORDER BY ml.is_primary DESC LIMIT 1`, [monitor.id, locationId]);
    const target = other || (await this.db.one('SELECT id, kind, code FROM locations WHERE id = $1', [locationId]));
    const queue = target.kind === 'probe' ? `probe-check-${target.code}` : 'check';
    await this.queue.send(queue, { monitorId: monitor.id, locationId: target.id, confirm: true, slot: Date.now(), intervalSec: monitor.interval_sec }, { startAfter: other ? 0 : 3 });
  }

  async emitState(monitor, state) {
    await this.events.emit(monitor.org_id, 'monitor.state', { id: monitor.public_id, name: monitor.name, status: state });
  }
}

module.exports = { AlarmsService };
