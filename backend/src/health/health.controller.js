const { Controller, Get, Header, Dependencies, Res, Bind } = require('@nestjs/common');
const { Public } = require('../common/auth');
const { DatabaseService } = require('../database/database.service');
const { QueueService } = require('../queue/queue.service');
const { ProcessHeartbeatService } = require('./process-heartbeat.service');

@Controller()
@Public()
@Dependencies(DatabaseService, QueueService, ProcessHeartbeatService)
class HealthController {
  constructor(db, queue, heartbeats) {
    Object.assign(this, { db, queue, heartbeats });
  }

  async snapshot() {
    const out = { db: false, queue: {}, schedulerLagMs: null, processes: [] };
    try {
      await this.db.query('SELECT 1');
      out.db = true;
      out.queue = await this.queue.depth();
      out.processes = await this.heartbeats.fleet();
      const lag = out.processes.filter((p) => p.role.includes('scheduler')).map((p) => p.info.schedulerLagMs || 0);
      out.schedulerLagMs = lag.length ? Math.max(...lag) : null;
    } catch {
      out.db = false;
    }
    return out;
  }

  @Get('health')
  @Bind(Res({ passthrough: true }))
  async health(res) {
    const s = await this.snapshot();
    const status = s.db ? 'ok' : 'down';
    res.status(s.db ? 200 : 503);
    return { status, database: s.db ? 'ok' : 'down', queueDepth: s.queue, schedulerLagMs: s.schedulerLagMs, time: new Date().toISOString() };
  }

  @Get('metrics')
  @Header('Content-Type', 'text/plain; version=0.0.4')
  async metrics() {
    const s = await this.snapshot();
    const states = await this.db.query('SELECT state, count(*)::int AS n FROM monitor_state GROUP BY state');
    const lines = ['# TYPE vigil_up gauge', `vigil_up ${s.db ? 1 : 0}`];
    for (const r of states) lines.push(`vigil_monitors{state="${r.state}"} ${r.n}`);
    for (const [name, depth] of Object.entries(s.queue)) lines.push(`vigil_queue_depth{queue="${name}"} ${depth}`);
    if (s.schedulerLagMs !== null) lines.push(`vigil_scheduler_lag_ms ${s.schedulerLagMs}`);
    for (const p of s.processes) lines.push(`vigil_process_age_seconds{process="${p.process_id}",role="${p.role}"} ${p.age_sec}`);
    return `${lines.join('\n')}\n`;
  }
}

module.exports = { HealthController };
