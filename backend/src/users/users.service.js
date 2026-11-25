const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { OrgsService } = require('../organizations/orgs.service');
const { SessionsService } = require('../auth/sessions.service');
const { toUserDto } = require('../auth/auth.service');
const { hashPassword, verifyPassword } = require('../auth/password');
const { badRequest, notFound } = require('../common/errors');

@Injectable()
@Dependencies(DatabaseService, AuditService, OrgsService, SessionsService)
class UsersService {
  constructor(db, audit, orgs, sessions) {
    Object.assign(this, { db, audit, orgs, sessions });
  }

  async me(auth) {
    const user = await this.db.one('SELECT * FROM users WHERE id = $1', [auth.userId]);
    if (!user) throw notFound('User');
    const organizations = await this.orgs.listForUser(user.id);
    const out = { user: toUserDto(user), organizations };
    if (auth.impersonatorId) {
      const staff = await this.db.one('SELECT name, email FROM users WHERE id = $1', [auth.impersonatorId]);
      out.impersonating = { by: staff?.email };
    }
    return out;
  }

  async update(auth, patch) {
    const user = await this.db.one('SELECT * FROM users WHERE id = $1', [auth.userId]);
    const changes = { name: patch.name, timezone: patch.timezone, locale: patch.locale, theme: patch.theme };
    if (patch.newPassword) {
      if (user.password_hash && !(await verifyPassword(user.password_hash, patch.currentPassword || ''))) throw badRequest('Current password is wrong');
      changes.passwordHash = await hashPassword(patch.newPassword);
      await this.sessions.revokeAll(user.id, auth.sessionId);
    }
    await this.db.updateRow('users', { id: user.id }, changes);
    await this.audit.log(auth, patch.newPassword ? 'user.password_change' : 'user.update', 'user', user.public_id);
    return this.me(auth);
  }

  async sessionsList(auth) {
    return { data: await this.sessions.list(auth.userId, auth.sessionId) };
  }
}

module.exports = { UsersService };
