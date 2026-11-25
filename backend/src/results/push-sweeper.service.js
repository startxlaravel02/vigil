const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { PipelineService } = require('./pipeline.service');
const { fail } = require('../checks/common/result');
const config = require('../config');
const { logger } = require('../common/logger');

const OVERDUE_HEARTBEATS = `
SELECT m.* FROM monitors m JOIN heartbeats h ON h.monitor_id = m.id JOIN monitor_state s ON s.monitor_id = m.id
WHERE m.type = 'heartbeat' AND m.paused IS FALSE
  AND COALESCE(h.last_ping_at, m.created_at) + make_interval(secs => (m.config->>'expectedPeriodSec')::int + (m.config->>'graceSec')::int) < now()
  AND (s.last_checked_at IS NULL OR s.last_checked_at < now() - make_interval(secs => (m.config->>'expectedPeriodSec')::int))
LIMIT 200`;

const STALE_METRICS = `
SELECT m.* FROM monitors m JOIN monitor_state s ON s.monitor_id = m.id
WHERE m.type IN ('node_metrics', 'server_metrics', 'rum') AND m.paused IS FALSE AND s.state <> 'down'
  AND COALESCE(s.last_checked_at, m.created_at) + make_interval(secs => COALESCE((m.config->>'staleAfterSec')::int, 300)) < now()
LIMIT 200`;

const STALE_MAILBOXES = `
SELECT m.*, a.status AS account_status, a.sync_error FROM monitors m JOIN mail_accounts a ON a.monitor_id = m.id JOIN monitor_state s ON s.monitor_id = m.id
WHERE m.type = 'mailbox_sync' AND m.paused IS FALSE AND s.state <> 'down'
  AND (a.status IN ('needs_attention', 'error') OR COALESCE(a.last_sync_at, a.created_at) < now() - interval '10 minutes')
LIMIT 200`;

// Push monitors cannot fail on their own, so the scheduler notices the silence: missed heartbeats, stopped metrics, stalled mail sync
@Injectable()
@Dependencies(DatabaseService, PipelineService)
class PushSweeperService {
  constructor(db, pipeline) {
    Object.assign(this, { db, pipeline });
  }

  onApplicationBootstrap() {
    if (!config.hasRole('scheduler')) return;
    this.timer = setInterval(() => this.sweep().catch((err) => logger.error({ err }, 'push sweep failed')), 5000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async sweep() {
    for (const m of await this.db.query(OVERDUE_HEARTBEATS)) {
      await this.pipeline.recordPush(m, fail(`No heartbeat received within ${m.config.expectedPeriodSec + m.config.graceSec} s`, { reason: 'timeout' }));
    }
    for (const m of await this.db.query(STALE_METRICS)) {
      await this.pipeline.recordPush(m, fail(`No data received for more than ${m.config.staleAfterSec || 300} s`, { reason: 'timeout' }));
    }
    for (const m of await this.db.query(STALE_MAILBOXES)) {
      const why = m.account_status === 'needs_attention' ? `Mailbox needs attention: ${m.sync_error || 'login failed'}` : 'No successful mailbox sync for 10 minutes';
      await this.pipeline.recordPush(m, fail(why, { reason: 'connection' }));
    }
  }
}

module.exports = { PushSweeperService };
