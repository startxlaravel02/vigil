const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { LimitsService } = require('../billing/limits.service');
const { MailerService } = require('../platform/mailer.service');
const { registry, CHANNEL_TYPES } = require('./channels');
const { buildMessage } = require('./message');
const { encryptJson, decryptJson } = require('../common/crypto');
const { getPath, setPath } = require('../common/path');
const { offsetResult, limitOffset } = require('../common/pagination');
const { Where } = require('../common/sql');
const { notFound, validationFailed } = require('../common/errors');

const MASK = '********';
const clone = (v) => JSON.parse(JSON.stringify(v ?? {}));

function validate(type, cfg) {
  const def = registry[type];
  if (!def) {
    if (type === 'in_app') return {};
    throw validationFailed([{ path: 'type', message: `Channel type must be one of ${CHANNEL_TYPES.join(', ')}` }]);
  }
  const r = def.schema.safeParse(cfg ?? {});
  if (!r.success) throw validationFailed(r.error.issues.map((i) => ({ path: ['config', ...i.path].join('.'), message: i.message })));
  return r.data;
}

function mask(type, cfg) {
  const out = clone(cfg);
  for (const path of registry[type]?.secrets || []) if (getPath(out, path) !== undefined) setPath(out, path, MASK);
  return out;
}

function unmask(type, incoming, existing) {
  const out = clone(incoming);
  for (const path of registry[type]?.secrets || []) if (getPath(out, path) === MASK) setPath(out, path, getPath(existing, path));
  return out;
}

const toDto = (r) => ({
  id: r.public_id, type: r.type, name: r.name, verified: r.verified, lastTestAt: r.last_test_at, lastError: r.last_error,
  config: mask(r.type, decryptJson(r.config_enc)), createdAt: r.created_at,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, LimitsService, MailerService)
class ChannelsService {
  constructor(db, audit, limits, mailer) {
    Object.assign(this, { db, audit, limits, mailer });
  }

  async list(auth, q) {
    const w = new Where().add('org_id = ?', auth.orgId).addIf(q.type, 'type = ?');
    const total = (await this.db.one(`SELECT count(*)::int AS n FROM alert_channels ${w.sql}`, w.params)).n;
    const rows = await this.db.query(`SELECT * FROM alert_channels ${w.sql} ORDER BY created_at, id ${limitOffset(q)}`, w.params);
    return offsetResult(rows.map(toDto), q, total);
  }

  async row(auth, publicId) {
    const row = await this.db.one('SELECT * FROM alert_channels WHERE org_id = $1 AND public_id = $2', [auth.orgId, publicId]);
    if (!row) throw notFound('Channel');
    return row;
  }

  async create(auth, body) {
    await this.limits.assertChannelType(auth.orgId, body.type);
    const cfg = validate(body.type, body.config);
    const row = await this.db.insertRow('alert_channels', { orgId: auth.orgId, type: body.type, name: body.name, configEnc: encryptJson(cfg), verified: body.type === 'in_app' });
    await this.audit.log(auth, 'channel.create', 'channel', row.publicId, { type: body.type, name: body.name });
    return toDto(await this.row(auth, row.publicId));
  }

  async update(auth, publicId, body) {
    const row = await this.row(auth, publicId);
    const patch = { name: body.name };
    if (body.config) {
      const merged = unmask(row.type, body.config, decryptJson(row.config_enc));
      patch.configEnc = encryptJson(validate(row.type, merged));
      patch.verified = false;
    }
    await this.db.updateRow('alert_channels', { id: row.id }, patch);
    await this.audit.log(auth, 'channel.update', 'channel', publicId, { name: body.name });
    return toDto(await this.row(auth, publicId));
  }

  async remove(auth, publicId) {
    const row = await this.row(auth, publicId);
    await this.db.query('DELETE FROM alert_channels WHERE id = $1', [row.id]);
    await this.audit.log(auth, 'channel.delete', 'channel', publicId, { name: row.name });
    return { ok: true };
  }

  async test(auth, publicId) {
    const row = await this.row(auth, publicId);
    const def = registry[row.type];
    let error = null;
    try {
      const message = buildMessage({ kind: 'test', monitor: { name: 'Test monitor', public_id: '', type: 'website', config: {} } });
      if (def) await def.send(decryptJson(row.config_enc), message, { mailer: this.mailer });
    } catch (err) {
      error = String(err.message).slice(0, 300);
    }
    await this.db.updateRow('alert_channels', { id: row.id }, { verified: !error, lastTestAt: new Date(), lastError: error });
    await this.audit.log(auth, 'channel.test', 'channel', publicId, { ok: !error });
    return { ok: !error, error };
  }
}

module.exports = { ChannelsService, validateChannelConfig: validate };
