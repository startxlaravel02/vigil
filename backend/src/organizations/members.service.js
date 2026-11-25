const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { LimitsService } = require('../billing/limits.service');
const { MailerService } = require('../platform/mailer.service');
const { OrgsService } = require('./orgs.service');
const { emailLayout } = require('../platform/email-layout');
const { sha256, randomToken } = require('../common/crypto');
const { conflict, notFound, forbidden } = require('../common/errors');
const { offsetResult, limitOffset } = require('../common/pagination');
const { internalIds } = require('../common/ids');
const config = require('../config');

@Injectable()
@Dependencies(DatabaseService, AuditService, LimitsService, MailerService, OrgsService)
class MembersService {
  constructor(db, audit, limits, mailer, orgs) {
    Object.assign(this, { db, audit, limits, mailer, orgs });
  }

  async listMembers(auth, orgPublicId, q) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId);
    const like = q.q ? `%${q.q}%` : '%';
    const total = (await this.db.one(
      'SELECT count(*)::int AS n FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND (u.name ILIKE $2 OR u.email ILIKE $2)', [org.id, like])).n;
    const rows = await this.db.query(
      `SELECT u.public_id, u.name, u.email, u.totp_enabled, m.role, m.project_scope, m.weekly_summary, m.created_at
       FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND (u.name ILIKE $2 OR u.email ILIKE $2)
       ORDER BY m.created_at, m.id ${limitOffset(q)}`, [org.id, like, ...[]]);
    const data = rows.map((r) => ({
      id: r.public_id, name: r.name, email: r.email, role: r.role, twoFactor: r.totp_enabled,
      projectScope: r.project_scope, weeklySummary: r.weekly_summary, joinedAt: r.created_at,
    }));
    return offsetResult(data, q, total);
  }

  async updateMember(auth, orgPublicId, userPublicId, patch) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId, 'admin');
    const target = await this.db.one(
      'SELECT m.id, m.role, m.user_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND u.public_id = $2', [org.id, userPublicId]);
    if (!target) throw notFound('Member');
    if (target.role === 'owner' && patch.role) throw forbidden('The owner role cannot be changed');
    const scope = patch.projectScope === undefined ? undefined : patch.projectScope && (await internalIds(this.db, 'projects', org.id, patch.projectScope));
    await this.db.updateRow('memberships', { id: target.id }, { role: patch.role, projectScope: scope, weeklySummary: patch.weeklySummary });
    await this.audit.log({ ...auth, orgId: org.id }, 'member.update', 'user', userPublicId, patch);
  }

  async removeMember(auth, orgPublicId, userPublicId) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId);
    const target = await this.db.one(
      'SELECT m.id, m.role, u.id AS user_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND u.public_id = $2', [org.id, userPublicId]);
    if (!target) throw notFound('Member');
    const self = target.user_id === auth.userId;
    if (!self && !['owner', 'admin'].includes(org.role)) throw forbidden();
    if (target.role === 'owner') throw conflict('The owner cannot be removed. Transfer ownership or delete the organisation.');
    await this.db.query('DELETE FROM memberships WHERE id = $1', [target.id]);
    await this.audit.log({ ...auth, orgId: org.id }, self ? 'member.leave' : 'member.remove', 'user', userPublicId);
  }

  async listInvitations(auth, orgPublicId, q) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId, 'admin');
    const total = (await this.db.one('SELECT count(*)::int AS n FROM invitations WHERE org_id = $1 AND accepted_at IS NULL', [org.id])).n;
    const rows = await this.db.query(
      `SELECT public_id, email, role, expires_at, created_at FROM invitations WHERE org_id = $1 AND accepted_at IS NULL
       ORDER BY created_at DESC ${limitOffset(q)}`, [org.id]);
    return offsetResult(rows.map((r) => ({ id: r.public_id, email: r.email, role: r.role, expiresAt: r.expires_at, createdAt: r.created_at })), q, total);
  }

  async invite(auth, orgPublicId, { email, role }) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId, 'admin');
    await this.limits.assertCan(org.id, 'members');
    const existing = await this.db.one(
      'SELECT 1 AS x FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.org_id = $1 AND lower(u.email) = lower($2)', [org.id, email]);
    if (existing) throw conflict('This person is already a member');
    const token = randomToken(32);
    const inv = await this.db.insertRow('invitations', {
      orgId: org.id, email: email.toLowerCase(), role, tokenHash: sha256(token), invitedBy: auth.userId,
      expiresAt: new Date(Date.now() + 7 * 86400000),
    });
    const { html, text } = emailLayout({
      title: `Join ${org.name} on Vigil`,
      lines: [`You have been invited to ${org.name} as ${role}. The invitation expires in 7 days.`],
      button: { label: 'Accept invitation', url: `${config.appUrl}/invite/${token}` },
    });
    await this.mailer.send({ to: email, subject: `Invitation to ${org.name} on Vigil`, text, html });
    await this.audit.log({ ...auth, orgId: org.id }, 'invitation.create', 'invitation', inv.publicId, { email, role });
    return { id: inv.publicId, email: inv.email, role, expiresAt: inv.expiresAt };
  }

  async revokeInvitation(auth, orgPublicId, invitationId) {
    const org = await this.orgs.requireMembership(auth.userId, orgPublicId, 'admin');
    const rows = await this.db.query('DELETE FROM invitations WHERE org_id = $1 AND public_id = $2 RETURNING id', [org.id, invitationId]);
    if (!rows.length) throw notFound('Invitation');
    await this.audit.log({ ...auth, orgId: org.id }, 'invitation.revoke', 'invitation', invitationId);
  }

  async describeInvitation(token) {
    const inv = await this.db.one(
      `SELECT i.email, i.role, o.name AS org_name, (SELECT 1 FROM users u WHERE lower(u.email) = lower(i.email)) AS has_account
       FROM invitations i JOIN organizations o ON o.id = i.org_id
       WHERE i.token_hash = $1 AND i.accepted_at IS NULL AND i.expires_at > now()`, [sha256(token)]);
    if (!inv) throw notFound('Invitation');
    return { email: inv.email, role: inv.role, orgName: inv.org_name, hasAccount: !!inv.has_account };
  }
}

module.exports = { MembersService };
