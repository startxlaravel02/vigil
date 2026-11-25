const { maskSecrets } = require('./monitor-secrets');

const SELECT = `
SELECT m.*, p.public_id AS project_public_id, p.name AS project_name,
  g.public_id AS group_public_id, g.name AS group_name, pol.public_id AS policy_public_id, par.public_id AS parent_public_id,
  s.state, s.since AS state_since, s.last_checked_at, s.last_response_ms, s.last_message, s.flapping, s.in_maintenance,
  (SELECT array_agg(l.public_id ORDER BY ml.is_primary DESC, l.id) FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id WHERE ml.monitor_id = m.id) AS location_ids,
  (SELECT array_agg(l.name ORDER BY ml.is_primary DESC, l.id) FROM monitor_locations ml JOIN locations l ON l.id = ml.location_id WHERE ml.monitor_id = m.id) AS location_names
FROM monitors m
JOIN projects p ON p.id = m.project_id
LEFT JOIN monitor_groups g ON g.id = m.group_id
LEFT JOIN alert_policies pol ON pol.id = m.policy_id
LEFT JOIN monitors par ON par.id = m.parent_id
LEFT JOIN monitor_state s ON s.monitor_id = m.id`;

function toDto(r, stats) {
  const status = r.paused ? 'paused' : r.state || 'pending';
  return {
    id: r.public_id, name: r.name, type: r.type, description: r.description, tags: r.tags,
    projectId: r.project_public_id, projectName: r.project_name, groupId: r.group_public_id, groupName: r.group_name,
    config: maskSecrets(r.config, r.secrets_enc), thresholds: r.thresholds,
    intervalSec: r.interval_sec, timeoutMs: r.timeout_ms, failureThreshold: r.failure_threshold, recoveryThreshold: r.recovery_threshold,
    confirm: r.confirm, policyId: r.policy_public_id, parentId: r.parent_public_id, paused: r.paused, badgePublic: r.badge_public,
    locationIds: r.location_ids || [], locationNames: r.location_names || [], isSystem: r.is_system,
    status, statusSince: r.state_since, flapping: !!r.flapping, lastCheckedAt: r.last_checked_at, lastResponseMs: r.last_response_ms, lastMessage: r.last_message,
    ingestToken: ['heartbeat', 'node_metrics', 'server_metrics', 'rum', 'mailbox_sync'].includes(r.type) ? r.secret_token : undefined,
    createdAt: r.created_at, updatedAt: r.updated_at,
    ...(stats ? stats(r.id) : {}),
  };
}

module.exports = { SELECT, toDto };
