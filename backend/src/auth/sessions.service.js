const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { sha256, randomToken } = require('../common/crypto');
const { unauthorized, notFound } = require('../common/errors');
const config = require('../config');

@Injectable()
@Dependencies(DatabaseService)
class SessionsService {
  constructor(db) {
    this.db = db;
  }

  expiry() {
    return new Date(Date.now() + config.jwt.refreshTtlDays * 86400000);
  }

  async create(userId, { ip, userAgent }, extra = {}) {
    const token = randomToken(48);
    const session = await this.db.insertRow('sessions', {
      userId, refreshHash: sha256(token), ip, userAgent,
      deviceFp: sha256(userAgent || ''), expiresAt: this.expiry(), ...extra,
    });
    return { session, refreshToken: token };
  }

  async rotate(refreshToken) {
    if (!refreshToken) throw unauthorized('No refresh token');
    const hash = sha256(refreshToken);
    const row = await this.db.one('SELECT * FROM sessions WHERE refresh_hash = $1', [hash]);
    if (!row) {
      await this.db.query('UPDATE sessions SET revoked_at = now() WHERE prev_refresh_hash = $1 AND revoked_at IS NULL', [hash]);
      throw unauthorized('Refresh token reuse detected, session revoked');
    }
    if (row.revoked_at || new Date(row.expires_at) < new Date()) throw unauthorized('Session expired');
    const next = randomToken(48);
    await this.db.query(
      'UPDATE sessions SET prev_refresh_hash = refresh_hash, refresh_hash = $1, last_used_at = now(), expires_at = $2 WHERE id = $3',
      [sha256(next), this.expiry(), row.id],
    );
    return { userId: row.user_id, sessionId: row.id, impersonatorId: row.impersonator_id, refreshToken: next };
  }

  async revokeByToken(refreshToken) {
    if (!refreshToken) return;
    await this.db.query('UPDATE sessions SET revoked_at = now() WHERE refresh_hash = $1', [sha256(refreshToken)]);
  }

  revokeAll(userId, exceptId = 0) {
    return this.db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND id <> $2 AND revoked_at IS NULL', [userId, exceptId]);
  }

  async list(userId, currentSessionId) {
    const rows = await this.db.query(
      `SELECT id, public_id, ip, user_agent, created_at, last_used_at, expires_at FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now() AND impersonator_id IS NULL ORDER BY created_at DESC LIMIT 50`,
      [userId],
    );
    return rows.map((r) => ({
      id: r.public_id, ip: r.ip, userAgent: r.user_agent, createdAt: r.created_at, lastUsedAt: r.last_used_at, current: r.id === currentSessionId,
    }));
  }

  async revokeByPublicId(userId, publicId) {
    const rows = await this.db.query('UPDATE sessions SET revoked_at = now() WHERE user_id = $1 AND public_id = $2 RETURNING id', [userId, publicId]);
    if (!rows.length) throw notFound('Session');
  }

  hasKnownDevice(userId, fp) {
    return this.db.one('SELECT 1 AS known FROM sessions WHERE user_id = $1 AND device_fp = $2 LIMIT 1', [userId, fp]);
  }
}

module.exports = { SessionsService };
