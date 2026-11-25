const os = require('os');
const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const config = require('../config');
const stats = require('../common/stats');
const { logger } = require('../common/logger');

@Injectable()
@Dependencies(DatabaseService)
class ProcessHeartbeatService {
  constructor(db) {
    this.db = db;
    this.processId = `${os.hostname()}:${process.pid}`;
  }

  onApplicationBootstrap() {
    this.beat();
    this.timer = setInterval(() => this.beat(), 10000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }

  async beat() {
    try {
      await this.db.query(
        `INSERT INTO process_heartbeats (process_id, role, info, beat_at) VALUES ($1, $2, $3, now())
         ON CONFLICT (process_id) DO UPDATE SET role = $2, info = $3, beat_at = now()`,
        [this.processId, config.roles.join(','), JSON.stringify({ ...stats, memoryMb: Math.round(process.memoryUsage().rss / 1048576), uptimeSec: Math.round(process.uptime()) })]);
      await this.db.query("DELETE FROM process_heartbeats WHERE beat_at < now() - interval '1 hour'");
    } catch (err) {
      logger.warn({ err }, 'heartbeat write failed');
    }
  }

  fleet() {
    return this.db.query('SELECT process_id, role, info, beat_at, extract(epoch FROM now() - beat_at)::int AS age_sec FROM process_heartbeats ORDER BY role, process_id');
  }
}

module.exports = { ProcessHeartbeatService };
