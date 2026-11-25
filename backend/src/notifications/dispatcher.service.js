const { Injectable, Dependencies } = require('@nestjs/common');

// Minutes until the quiet period ends, or 0 when alerts may go out now
function quietDelayMs(quiet, now = new Date()) {
  if (!quiet) return 0;
  const parts = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: quiet.timezone || 'UTC' }).formatToParts(now);
  const current = Number(parts.find((p) => p.type === 'hour').value) % 24 * 60 + Number(parts.find((p) => p.type === 'minute').value);
  const toMin = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const start = toMin(quiet.start);
  const end = toMin(quiet.end);
  const inside = start <= end ? current >= start && current < end : current >= start || current < end;
  if (!inside) return 0;
  return ((end - current + 1440) % 1440) * 60000;
}

@Injectable()
@Dependencies()
class DispatcherService {
  async resolve(tx, monitor) {
    if (!monitor.policy_id) return null;
    const policy = await tx.one('SELECT * FROM alert_policies WHERE id = $1', [monitor.policy_id]);
    if (!policy) return null;
    const channelIds = [...new Set(policy.steps.flatMap((s) => s.channelIds || []))];
    const userIds = [...new Set(policy.steps.flatMap((s) => s.userIds || []))];
    const channels = channelIds.length ? await tx.query('SELECT id, public_id, type FROM alert_channels WHERE org_id = $1 AND public_id = ANY($2::uuid[])', [monitor.org_id, channelIds]) : [];
    const users = userIds.length ? await tx.query('SELECT id, public_id FROM users WHERE public_id = ANY($1::uuid[])', [userIds]) : [];
    return { policy, channels: new Map(channels.map((c) => [c.public_id, c])), users: new Map(users.map((u) => [u.public_id, u])) };
  }

  targetsOf(step, resolved) {
    return [
      ...(step.channelIds || []).map((id) => resolved.channels.get(id)).filter(Boolean).map((c) => ({ channelId: c.id })),
      ...(step.userIds || []).map((id) => resolved.users.get(id)).filter(Boolean).map((u) => ({ userId: u.id })),
    ];
  }

  insert(tx, base, target, kind, step, delayMs, payload) {
    return tx.insertRow('notifications', {
      ...base, channelId: target.channelId ?? null, userId: target.userId ?? null, kind, step,
      nextAttemptAt: new Date(Date.now() + delayMs), payload,
    });
  }

  // Every step becomes a delayed row; the notifier skips later steps once the incident is acknowledged or resolved
  async scheduleIncident(tx, incident, monitor) {
    const resolved = await this.resolve(tx, monitor);
    if (!resolved) return 0;
    const { policy } = resolved;
    const base = { orgId: monitor.org_id, incidentId: incident.id, monitorId: monitor.id };
    let count = 0;
    for (const [i, step] of policy.steps.entries()) {
      for (const target of this.targetsOf(step, resolved)) {
        const quiet = incident.severity === 'down' && policy.quiet_hours?.allowCritical !== false ? 0 : quietDelayMs(policy.quiet_hours);
        await this.insert(tx, base, target, i === 0 ? 'opened' : 'escalation', i, step.delayMin * 60000 + quiet, { severity: incident.severity });
        count++;
      }
    }
    if (policy.repeat_minutes && policy.repeat_max > 0) {
      const first = this.targetsOf(policy.steps[0], resolved);
      for (let n = 1; n <= policy.repeat_max; n++) {
        for (const target of first) await this.insert(tx, base, target, 'reminder', 0, n * policy.repeat_minutes * 60000, {});
      }
    }
    return count;
  }

  // Notices that are not tied to an incident or that must go out once (flapping, expiry, reminders)
  async scheduleNotice(tx, { monitor, incident, kind, payload = {} }) {
    const resolved = await this.resolve(tx, monitor);
    if (!resolved) return 0;
    const { policy } = resolved;
    const delay = quietDelayMs(policy.quiet_hours);
    let count = 0;
    for (const target of this.targetsOf(policy.steps[0], resolved)) {
      await this.insert(tx, { orgId: monitor.org_id, incidentId: incident?.id ?? null, monitorId: monitor.id }, target, kind, 0, delay, payload);
      count++;
    }
    return count;
  }

  async scheduleRecovery(tx, incident, monitor) {
    await tx.query("UPDATE notifications SET status = 'skipped' WHERE incident_id = $1 AND status IN ('pending', 'retry') AND kind IN ('escalation', 'reminder')", [incident.id]);
    const targets = await tx.query(
      "SELECT DISTINCT channel_id, user_id FROM notifications WHERE incident_id = $1 AND kind IN ('opened', 'escalation') AND status IN ('sent', 'pending', 'sending')", [incident.id]);
    for (const t of targets) {
      await this.insert(tx, { orgId: monitor.org_id, incidentId: incident.id, monitorId: monitor.id }, { channelId: t.channel_id, userId: t.user_id }, 'recovered', 0, 1500, {});
    }
    return targets.length;
  }
}

module.exports = { DispatcherService, quietDelayMs };
