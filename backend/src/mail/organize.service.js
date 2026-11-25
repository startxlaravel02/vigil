const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { notFound, conflict } = require('../common/errors');

const labelDto = (l) => ({ id: l.public_id, name: l.name, color: l.color, count: l.count });
const ruleDto = (r) => ({ id: r.public_id, name: r.name, conditions: r.conditions, actions: r.actions, active: r.active });
const cannedDto = (c) => ({ id: c.public_id, name: c.name, body: c.body });

const FIELDS = { from: (m) => `${m.from_name || ''} ${m.from_email || ''}`, to: (m) => JSON.stringify(m.to_json || []), subject: (m) => m.subject || '', body: (m) => m.body_text || '' };
const OPS = {
  contains: (a, b) => a.includes(b), equals: (a, b) => a === b, starts: (a, b) => a.startsWith(b),
  matches: (a, b) => { try { return new RegExp(b, 'i').test(a); } catch { return false; } },
};

function ruleMatches(rule, message) {
  const tests = (rule.conditions.rules || []).map((c) => OPS[c.op]?.(String(FIELDS[c.field]?.(message) ?? '').toLowerCase(), String(c.value).toLowerCase()) ?? false);
  if (!tests.length) return false;
  return rule.conditions.match === 'any' ? tests.some(Boolean) : tests.every(Boolean);
}

@Injectable()
@Dependencies(DatabaseService, AuditService)
class MailOrganizeService {
  constructor(db, audit) {
    Object.assign(this, { db, audit });
  }

  async labels(auth) {
    const rows = await this.db.query(
      `SELECT l.*, (SELECT count(DISTINCT m.thread_id)::int FROM mail_message_labels ml JOIN mail_messages m ON m.id = ml.message_id WHERE ml.label_id = l.id) AS count FROM mail_labels l WHERE l.org_id = $1 ORDER BY l.name`, [auth.orgId]);
    return { data: rows.map(labelDto) };
  }

  async createLabel(auth, body) {
    const dup = await this.db.one('SELECT id FROM mail_labels WHERE org_id = $1 AND lower(name) = lower($2)', [auth.orgId, body.name]);
    if (dup) throw conflict('A label with this name already exists');
    const row = await this.db.insertRow('mail_labels', { orgId: auth.orgId, name: body.name, color: body.color || '#7c5cff' });
    return labelDto({ public_id: row.publicId, name: body.name, color: body.color || '#7c5cff', count: 0 });
  }

  async updateLabel(auth, publicId, body) {
    const rows = await this.db.query('UPDATE mail_labels SET name = COALESCE($3, name), color = COALESCE($4, color) WHERE org_id = $1 AND public_id = $2 RETURNING *', [auth.orgId, publicId, body.name || null, body.color || null]);
    if (!rows.length) throw notFound('Label');
    return labelDto(rows[0]);
  }

  async removeLabel(auth, publicId) {
    const rows = await this.db.query('DELETE FROM mail_labels WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Label');
    return { ok: true };
  }

  async rules(auth) {
    return { data: (await this.db.query('SELECT * FROM mail_rules WHERE org_id = $1 ORDER BY id', [auth.orgId])).map(ruleDto) };
  }

  async saveRule(auth, body, publicId) {
    if (publicId) {
      const rows = await this.db.query('UPDATE mail_rules SET name = COALESCE($3, name), conditions = COALESCE($4, conditions), actions = COALESCE($5, actions), active = COALESCE($6, active) WHERE org_id = $1 AND public_id = $2 RETURNING *',
        [auth.orgId, publicId, body.name ?? null, body.conditions ? JSON.stringify(body.conditions) : null, body.actions ? JSON.stringify(body.actions) : null, body.active ?? null]);
      if (!rows.length) throw notFound('Rule');
      return ruleDto(rows[0]);
    }
    const row = await this.db.insertRow('mail_rules', { orgId: auth.orgId, name: body.name, conditions: body.conditions, actions: body.actions, active: body.active ?? true });
    return ruleDto({ public_id: row.publicId, name: body.name, conditions: body.conditions, actions: body.actions, active: body.active ?? true });
  }

  async removeRule(auth, publicId) {
    const rows = await this.db.query('DELETE FROM mail_rules WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Rule');
    return { ok: true };
  }

  async canned(auth) {
    return { data: (await this.db.query('SELECT * FROM mail_canned_replies WHERE org_id = $1 ORDER BY name', [auth.orgId])).map(cannedDto) };
  }

  async saveCanned(auth, body, publicId) {
    if (publicId) {
      const rows = await this.db.query('UPDATE mail_canned_replies SET name = COALESCE($3, name), body = COALESCE($4, body) WHERE org_id = $1 AND public_id = $2 RETURNING *', [auth.orgId, publicId, body.name ?? null, body.body ?? null]);
      if (!rows.length) throw notFound('Canned reply');
      return cannedDto(rows[0]);
    }
    const row = await this.db.insertRow('mail_canned_replies', { orgId: auth.orgId, name: body.name, body: body.body });
    return cannedDto({ public_id: row.publicId, name: body.name, body: body.body });
  }

  async removeCanned(auth, publicId) {
    const rows = await this.db.query('DELETE FROM mail_canned_replies WHERE org_id = $1 AND public_id = $2 RETURNING id', [auth.orgId, publicId]);
    if (!rows.length) throw notFound('Canned reply');
    return { ok: true };
  }

  // Runs active rules on a freshly stored message (called by the sync worker and the demo seed)
  async applyRules(orgId, message) {
    const rules = await this.db.query('SELECT * FROM mail_rules WHERE org_id = $1 AND active ORDER BY id', [orgId]);
    for (const rule of rules.filter((r) => ruleMatches(r, message))) {
      for (const a of rule.actions) await this.runAction(orgId, message, a);
    }
  }

  async runAction(orgId, message, action) {
    if (action.type === 'label') {
      const l = await this.db.one('SELECT id FROM mail_labels WHERE org_id = $1 AND public_id = $2', [orgId, action.labelId]);
      if (l) await this.db.query('INSERT INTO mail_message_labels (message_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [message.id, l.id]);
    } else if (action.type === 'mark_read') await this.db.query('UPDATE mail_messages SET is_read = true WHERE id = $1', [message.id]);
    else if (action.type === 'star') await this.db.query('UPDATE mail_messages SET is_starred = true WHERE id = $1', [message.id]);
    else if (action.type === 'archive') {
      await this.db.query("UPDATE mail_messages SET folder_id = COALESCE((SELECT id FROM mail_folders WHERE account_id = $2 AND role = 'archive'), folder_id) WHERE id = $1", [message.id, message.account_id]);
    } else if (action.type === 'assign' && message.thread_id) {
      const u = await this.db.one('SELECT u.id FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.public_id = $1 AND m.org_id = $2', [action.userId, orgId]);
      if (u) await this.db.query('UPDATE mail_threads SET assigned_to = $2 WHERE id = $1', [message.thread_id, u.id]);
    }
  }
}

module.exports = { MailOrganizeService, ruleMatches };
