const { defineEntity: E } = require('../define-entity');

const stamps = 'createdAt:d updatedAt:d';
const pub = 'publicId:u';

const entities = [
  E('Plan', 'plans', `code:t name:t priceMonthCents:n maxMonitors:n minIntervalSec:n maxLocations:n maxMembers:n maxMailboxes:n maxStatusPages:n retentionDays:n channelTypes:a maxSendsPerDay:n maxMailStorageMb:n sortOrder:n active:b ${stamps}`),
  E('Organization', 'organizations', `${pub} name:t slug:t planId:i billingStatus:t graceUntil:d stripeCustomerId:t stripeSubscriptionId:t enforce2fa:b timezone:t settings:j isSystem:b deletedAt:d deletionScheduledAt:d ${stamps}`),
  E('User', 'users', `${pub} email:t passwordHash:t name:t timezone:t locale:t theme:t totpSecretEnc:t totpEnabled:b recoveryCodes:j status:t emailVerifiedAt:d isStaff:b googleId:t lastLoginAt:d ${stamps}`),
  E('Membership', 'memberships', `${stamps} orgId:i userId:i role:t projectScope:j weeklySummary:b`),
  E('Invitation', 'invitations', `${pub} orgId:i email:t role:t tokenHash:t invitedBy:i expiresAt:d acceptedAt:d ${stamps}`),
  E('ApiKey', 'api_keys', `${pub} orgId:i createdBy:i name:t keyPrefix:t keyHash:t scopes:a lastUsedAt:d revokedAt:d ${stamps}`),
  E('Session', 'sessions', `${pub} userId:i refreshHash:t prevRefreshHash:t ip:t userAgent:t deviceFp:t impersonatorId:i impersonatedOrgId:i expiresAt:d revokedAt:d lastUsedAt:d ${stamps}`),
  E('AuthToken', 'auth_tokens', `userId:i type:t tokenHash:t expiresAt:d usedAt:d ${stamps}`),
  E('Subscription', 'subscriptions', `orgId:i planId:i provider:t status:t externalId:t currentPeriodEnd:d ${stamps}`),
  E('UsageCounter', 'usage_counters', `orgId:i period:t checkRuns:i mailSent:n mailSentDay:t mailSentToday:n ${stamps}`),
  E('AlertChannel', 'alert_channels', `${pub} orgId:i type:t name:t configEnc:t verified:b lastTestAt:d lastError:t ${stamps}`),
  E('AlertPolicy', 'alert_policies', `${pub} orgId:i name:t steps:j quietHours:j repeatMinutes:n repeatMax:n ${stamps}`),
  E('Project', 'projects', `${pub} orgId:i name:t slug:t defaultPolicyId:i ${stamps}`),
  E('Location', 'locations', `${pub} orgId:i code:t name:t region:t kind:t tokenHash:t allowPrivate:b version:t lastSeenAt:d ${stamps}`),
  E('MonitorGroup', 'monitor_groups', `${pub} orgId:i projectId:i name:t badgePublic:b ${stamps}`),
  E('Monitor', 'monitors', `${pub} orgId:i projectId:i groupId:i type:t name:t description:t tags:a config:j secretsEnc:t thresholds:j intervalSec:n timeoutMs:n failureThreshold:n recoveryThreshold:n confirm:b policyId:i parentId:i paused:b nextRunAt:d secretToken:t badgePublic:b isSystem:b createdBy:i ${stamps}`),
  E('MonitorLocation', 'monitor_locations', 'monitorId:i! locationId:i! isPrimary:b'),
  E('MonitorState', 'monitor_state', 'monitorId:i! orgId:i state:t since:d consecutiveFailures:n consecutiveSuccesses:n lastResultId:i lastCheckedAt:d lastResponseMs:f lastMessage:t flapping:b recentChanges:j anomalyStreak:n expiryMark:n inMaintenance:b enrichment:j updatedAt:d'),
  E('Baseline', 'baselines', 'monitorId:i! hash:t textSnapshot:t structure:j updatedAt:d'),
  E('Incident', 'incidents', `${pub} orgId:i monitorId:i state:t severity:t startedAt:d acknowledgedAt:d acknowledgedBy:i assignedTo:i resolvedAt:d durationSec:n cause:t triggerResult:j parentIncidentId:i suppressed:b ${stamps}`),
  E('IncidentEvent', 'incident_events', 'incidentId:i type:t actorId:i body:t meta:j createdAt:d'),
  E('Notification', 'notifications', 'orgId:i incidentId:i monitorId:i channelId:i userId:i kind:t step:n status:t attempts:n nextAttemptAt:d sentAt:d error:t payload:j createdAt:d'),
  E('MaintenanceWindow', 'maintenance_windows', `${pub} orgId:i name:t scopeType:t scopeId:i startsAt:d endsAt:d cron:t durationMin:n timezone:t ${stamps}`),
  E('StatusPage', 'status_pages', `${pub} orgId:i projectId:i slug:t name:t description:t customDomain:t theme:j published:b ${stamps}`),
  E('StatusComponent', 'status_components', `${pub} pageId:i name:t description:t monitorId:i groupId:i position:n ${stamps}`),
  E('StatusIncident', 'status_incidents', `${pub} pageId:i kind:t title:t status:t impact:t startsAt:d endsAt:d resolvedAt:d ${stamps}`),
  E('StatusUpdate', 'status_updates', `incidentId:i status:t body:t ${stamps}`),
  E('StatusSubscriber', 'status_subscribers', `pageId:i email:t token:t verified:b ${stamps}`),
  E('SavedView', 'saved_views', `${pub} orgId:i userId:i scope:t name:t filters:j ${stamps}`),
  E('MonitorTemplate', 'monitor_templates', `orgId:i name:t type:t settings:j ${stamps}`),
  E('AuditLog', 'audit_logs', 'orgId:i actorId:i action:t entityType:t entityId:t ip:t meta:j createdAt:d'),
  E('InboxNotification', 'inbox_notifications', 'userId:i orgId:i type:t payload:j readAt:d createdAt:d'),
];

module.exports = { entities };
