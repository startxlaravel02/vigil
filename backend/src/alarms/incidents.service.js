const { Injectable, Dependencies } = require('@nestjs/common');

const SEVERITY_RANK = { degraded: 1, down: 2 };

// Lifecycle of an incident inside the alarm engine transaction. API-facing operations live in incidents-api.service.js
@Injectable()
@Dependencies()
class IncidentsService {
  findOpen(tx, monitorId) {
    return tx.one('SELECT * FROM incidents WHERE monitor_id = $1 AND resolved_at IS NULL ORDER BY started_at DESC LIMIT 1', [monitorId]);
  }

  async open(tx, monitor, { severity, cause, trigger, parentIncidentId }) {
    const existing = await this.findOpen(tx, monitor.id);
    if (existing) {
      if (SEVERITY_RANK[severity] > SEVERITY_RANK[existing.severity]) {
        await tx.query('UPDATE incidents SET severity = $2, cause = $3 WHERE id = $1', [existing.id, severity, cause]);
        await tx.insertRow('incident_events', { incidentId: existing.id, type: 'severity_changed', body: `Severity changed from ${existing.severity} to ${severity}: ${cause}` });
        return { incident: { ...existing, severity, cause }, created: false, escalated: true };
      }
      return { incident: existing, created: false, escalated: false };
    }
    const row = await tx.insertRow('incidents', {
      orgId: monitor.org_id, monitorId: monitor.id, state: 'open', severity, startedAt: new Date(), cause: (cause || '').slice(0, 500),
      triggerResult: trigger || null, parentIncidentId: parentIncidentId ?? null, suppressed: !!parentIncidentId,
    });
    await tx.insertRow('incident_events', { incidentId: row.id, type: 'opened', body: cause, meta: { severity, parentIncidentId: parentIncidentId ?? null } });
    return { incident: await tx.one('SELECT * FROM incidents WHERE id = $1', [row.id]), created: true, escalated: false };
  }

  async resolve(tx, incident) {
    const rows = await tx.query(
      `UPDATE incidents SET state = 'resolved', resolved_at = now(), duration_sec = GREATEST(0, extract(epoch FROM now() - started_at)::int)
       WHERE id = $1 AND resolved_at IS NULL RETURNING *`, [incident.id]);
    if (!rows.length) return null;
    await tx.insertRow('incident_events', { incidentId: incident.id, type: 'resolved', body: `Recovered after ${rows[0].duration_sec} s` });
    return rows[0];
  }

  async parentOpenIncident(tx, monitor) {
    if (!monitor.parent_id) return null;
    const parent = await tx.one(
      `SELECT i.id FROM monitor_state s JOIN incidents i ON i.monitor_id = s.monitor_id AND i.resolved_at IS NULL
       WHERE s.monitor_id = $1 AND s.state = 'down' ORDER BY i.started_at DESC LIMIT 1`, [monitor.parent_id]);
    return parent ? parent.id : null;
  }
}

module.exports = { IncidentsService };
