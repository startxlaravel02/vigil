const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { QueueService } = require('../queue/queue.service');
const { PipelineService } = require('../results/pipeline.service');
const { normalize } = require('../checks/execute');
const { mergeSecrets } = require('../monitors/monitor-secrets');
const { randomToken, sha256 } = require('../common/crypto');
const { notFound, unauthorized, forbidden } = require('../common/errors');

const online = (r) => !!r.last_seen_at && Date.now() - new Date(r.last_seen_at) < 120000;
const dto = (r) => ({
  id: r.public_id, code: r.code, name: r.name, region: r.region, kind: r.kind, allowPrivate: r.allow_private, version: r.version,
  lastSeenAt: r.last_seen_at, online: r.kind === 'builtin' ? true : online(r), builtin: !r.org_id,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, QueueService, PipelineService)
class ProbesService {
  constructor(db, audit, queue, pipeline) {
    Object.assign(this, { db, audit, queue, pipeline });
  }

  async list(auth) {
    const rows = await this.db.query('SELECT * FROM locations WHERE org_id IS NULL OR org_id = $1 ORDER BY org_id NULLS FIRST, name', [auth.orgId]);
    return { data: rows.map(dto) };
  }

  async create(auth, body) {
    const token = `vgp_${randomToken(32)}`;
    const code = `probe-${randomToken(5).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
    const row = await this.db.insertRow('locations', { orgId: auth.orgId, code, name: body.name, region: body.region ?? null, kind: 'probe', tokenHash: sha256(token), allowPrivate: body.allowPrivate ?? false });
    await this.audit.log(auth, 'probe.create', 'probe', row.publicId, { name: body.name });
    return { ...dto(await this.db.one('SELECT * FROM locations WHERE id = $1', [row.id])), token };
  }

  async own(auth, publicId) {
    const r = await this.db.one('SELECT * FROM locations WHERE org_id = $1 AND public_id = $2', [auth.orgId, publicId]);
    if (!r) throw notFound('Probe');
    return r;
  }

  // Private probes are edited by their owning org's admins; the shared built-in location (org_id
  // NULL) is global, so only staff may set its country.
  async update(auth, publicId, patch) {
    const r = await this.db.one('SELECT * FROM locations WHERE public_id = $1', [publicId]);
    if (!r) throw notFound('Probe');
    if (r.org_id) {
      if (r.org_id !== auth.orgId) throw notFound('Probe');
      await this.db.updateRow('locations', { id: r.id }, { name: patch.name, region: patch.region });
    } else {
      if (!auth.isStaff) throw forbidden('Staff access required');
      await this.db.updateRow('locations', { id: r.id }, { region: patch.region });
    }
    await this.audit.log(auth, 'probe.update', 'probe', publicId, patch);
    return dto(await this.db.one('SELECT * FROM locations WHERE id = $1', [r.id]));
  }

  async rotate(auth, publicId) {
    const r = await this.own(auth, publicId);
    const token = `vgp_${randomToken(32)}`;
    await this.db.query('UPDATE locations SET token_hash = $2 WHERE id = $1', [r.id, sha256(token)]);
    return { token };
  }

  async remove(auth, publicId) {
    const r = await this.own(auth, publicId);
    await this.db.query('DELETE FROM locations WHERE id = $1', [r.id]);
    await this.audit.log(auth, 'probe.delete', 'probe', publicId);
    return { ok: true };
  }

  async authenticate(header, version) {
    const token = String(header || '').replace(/^Bearer\s+/i, '');
    const loc = token && (await this.db.one("SELECT * FROM locations WHERE token_hash = $1 AND kind = 'probe'", [sha256(token)]));
    if (!loc) throw unauthorized('Invalid probe token');
    await this.db.query('UPDATE locations SET last_seen_at = now(), version = COALESCE($2, version) WHERE id = $1', [loc.id, version || null]);
    return loc;
  }

  // The probe pulls jobs for its own queue; secrets are decrypted here and travel over TLS only to the owner's probe
  async poll(loc, max) {
    const name = `probe-check-${loc.code}`;
    const jobs = (await this.queue.fetch(name, max)) || [];
    const out = [];
    for (const job of jobs) {
      const m = await this.db.one('SELECT * FROM monitors WHERE id = $1 AND NOT paused', [job.data.monitorId]);
      if (!m || m.org_id !== loc.org_id) { await this.queue.complete(name, [job.id]); continue; }
      out.push({ jobId: job.id, monitorId: m.public_id, type: m.type, config: mergeSecrets(m.config, m.secrets_enc), timeoutMs: m.timeout_ms, confirm: !!job.data.confirm, allowPrivate: loc.allow_private });
    }
    return { jobs: out };
  }

  async submit(loc, body) {
    const m = await this.db.one('SELECT * FROM monitors WHERE public_id = $1 AND org_id = $2', [body.monitorId, loc.org_id]);
    if (!m) throw notFound('Monitor');
    const link = await this.db.one('SELECT is_primary FROM monitor_locations WHERE monitor_id = $1 AND location_id = $2', [m.id, loc.id]);
    if (!link) throw forbidden('Monitor is not assigned to this probe');
    if (body.jobId) await this.queue.complete(`probe-check-${loc.code}`, [body.jobId]).catch(() => {});
    await this.pipeline.handle(m, loc.id, normalize(body.result), { isPrimary: link.is_primary, isConfirmation: !!body.confirm });
    return { ok: true };
  }
}

module.exports = { ProbesService };
