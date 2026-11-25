const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { sha256, randomToken } = require('../common/crypto');
const { offsetResult, limitOffset } = require('../common/pagination');
const { notFound } = require('../common/errors');

@Injectable()
@Dependencies(DatabaseService, AuditService)
class ApiKeysService {
  constructor(db, audit) {
    this.db = db;
    this.audit = audit;
  }

  async list(auth, q) {
    const total = (await this.db.one('SELECT count(*)::int AS n FROM api_keys WHERE org_id = $1 AND revoked_at IS NULL', [auth.orgId])).n;
    const rows = await this.db.query(
      `SELECT public_id, name, key_prefix, scopes, last_used_at, created_at FROM api_keys
       WHERE org_id = $1 AND revoked_at IS NULL ORDER BY created_at DESC ${limitOffset(q)}`, [auth.orgId]);
    const data = rows.map((r) => ({ id: r.public_id, name: r.name, prefix: r.key_prefix, scopes: r.scopes, lastUsedAt: r.last_used_at, createdAt: r.created_at }));
    return offsetResult(data, q, total);
  }

  async create(auth, { name, scopes }) {
    const key = `vgl_${randomToken(30)}`;
    const row = await this.db.insertRow('api_keys', {
      orgId: auth.orgId, createdBy: auth.userId, name, scopes, keyPrefix: key.slice(0, 12), keyHash: sha256(key),
    });
    await this.audit.log(auth, 'api_key.create', 'api_key', row.publicId, { name, scopes });
    return { id: row.publicId, name, scopes, prefix: row.keyPrefix, key };
  }

  async revoke(auth, publicId) {
    const rows = await this.db.query('UPDATE api_keys SET revoked_at = now() WHERE org_id = $1 AND public_id = $2 AND revoked_at IS NULL RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('API key');
    await this.audit.log(auth, 'api_key.revoke', 'api_key', publicId);
    return { ok: true };
  }
}

module.exports = { ApiKeysService };
