const { Injectable, Dependencies } = require('@nestjs/common');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { MailerService } = require('../platform/mailer.service');
const { OrgsService } = require('../organizations/orgs.service');
const { SessionsService } = require('./sessions.service');
const { TwoFaService } = require('./twofa.service');
const { emailLayout } = require('../platform/email-layout');
const { hashPassword, verifyPassword } = require('./password');
const { signAccess } = require('./tokens');
const { sha256, randomToken } = require('../common/crypto');
const { AppError, conflict, forbidden, unauthorized, badRequest } = require('../common/errors');
const config = require('../config');

const COOKIE = 'vigil_rt';
const cookieOptions = () => ({
  httpOnly: true, secure: config.isProd, sameSite: 'lax', path: '/api/v1/auth', maxAge: config.jwt.refreshTtlDays * 86400000,
});

const toUserDto = (u) => ({
  id: u.public_id, email: u.email, name: u.name, timezone: u.timezone, locale: u.locale, theme: u.theme,
  twoFactor: u.totp_enabled, isStaff: u.is_staff, emailVerified: !!u.email_verified_at, hasPassword: !!u.password_hash,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, MailerService, OrgsService, SessionsService, TwoFaService)
class AuthService {
  constructor(db, audit, mailer, orgs, sessions, twofa) {
    Object.assign(this, { db, audit, mailer, orgs, sessions, twofa });
  }

  clientInfo(req) {
    return { ip: req.ip, userAgent: String(req.headers['user-agent'] || '').slice(0, 300) };
  }

  async issue(user, req, res, extra = {}) {
    const info = this.clientInfo(req);
    const known = await this.sessions.hasKnownDevice(user.id, sha256(info.userAgent));
    const { session, refreshToken } = await this.sessions.create(user.id, info, extra.session);
    await this.db.updateRow('users', { id: user.id }, { lastLoginAt: new Date() });
    res.cookie(COOKIE, refreshToken, cookieOptions());
    if (!known && !extra.session) this.alertNewDevice(user, info).catch(() => {});
    return this.accessResponse(user, session.id, extra.accessClaims);
  }

  accessResponse(user, sessionId, claims = {}) {
    return { accessToken: signAccess({ uid: user.id, sid: sessionId, ...claims }), expiresIn: config.jwt.accessTtlSec, user: toUserDto(user) };
  }

  async alertNewDevice(user, info) {
    const prior = await this.db.one('SELECT count(*)::int AS n FROM sessions WHERE user_id = $1', [user.id]);
    if (prior.n <= 1) return;
    const { html, text } = emailLayout({
      title: 'New sign-in to your account',
      lines: [`A new device signed in from IP ${info.ip}.`, `Device: ${info.userAgent || 'unknown'}`, 'If this was not you, change your password and revoke sessions in Settings.'],
    });
    await this.mailer.send({ to: user.email, subject: 'New sign-in to Vigil', text, html });
  }

  async createToken(userId, type, ttlMs) {
    const token = randomToken(32);
    await this.db.insertRow('auth_tokens', { userId, type, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttlMs) });
    return token;
  }

  async consumeToken(token, type) {
    const rows = await this.db.query(
      'UPDATE auth_tokens SET used_at = now() WHERE token_hash = $1 AND type = $2 AND used_at IS NULL AND expires_at > now() RETURNING user_id',
      [sha256(token), type]);
    if (!rows.length) throw badRequest('This link is invalid or has expired');
    return rows[0].user_id;
  }

  async sendVerification(user) {
    const token = await this.createToken(user.id, 'verify', 3 * 86400000);
    const { html, text } = emailLayout({
      title: 'Confirm your email', lines: ['Confirm your email address to finish setting up your Vigil account.'],
      button: { label: 'Confirm email', url: `${config.appUrl}/verify-email?token=${token}` },
    });
    await this.mailer.send({ to: user.email, subject: 'Confirm your Vigil email', text, html });
  }

  async register(req, res, input) {
    if (!config.publicRegistration) throw forbidden('Registration is closed');
    if (await this.db.one('SELECT 1 AS x FROM users WHERE lower(email) = lower($1)', [input.email])) throw conflict('An account with this email already exists', 'EMAIL_TAKEN');
    const passwordHash = await hashPassword(input.password);
    const verified = !config.emailVerificationRequired;
    const user = await this.db.tx(async (tx) => {
      const u = await tx.insertRow('users', {
        email: input.email.toLowerCase(), passwordHash, name: input.name, timezone: input.timezone || 'UTC',
        emailVerifiedAt: verified ? new Date() : null,
      });
      await this.orgs.create({ id: u.id, email: u.email, timezone: u.timezone }, input.orgName || `${input.name}'s workspace`, tx);
      return u;
    });
    const row = await this.db.one('SELECT * FROM users WHERE id = $1', [user.id]);
    await this.audit.log({ userId: user.id, ip: req.ip }, 'auth.register', 'user', row.public_id);
    if (!verified) {
      await this.sendVerification(row);
      return { verificationRequired: true };
    }
    return this.issue(row, req, res);
  }

  async login(req, res, { email, password, totpCode }) {
    const user = await this.db.one('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);
    if (!user || !(await verifyPassword(user.password_hash, password))) throw unauthorized('Invalid email or password');
    if (user.status !== 'active') throw forbidden('This account is disabled');
    if (config.emailVerificationRequired && !user.email_verified_at) throw new AppError(403, 'EMAIL_NOT_VERIFIED', 'Confirm your email before signing in');
    if (user.totp_enabled) {
      if (!totpCode) throw new AppError(401, 'TWO_FACTOR_REQUIRED', 'Enter your authentication code');
      if (!(await this.twofa.verify(user.id, totpCode))) throw new AppError(401, 'INVALID_2FA', 'Invalid authentication code');
    }
    await this.audit.log({ userId: user.id, ip: req.ip }, 'auth.login', 'user', user.public_id);
    return this.issue(user, req, res);
  }

  async refresh(req, res) {
    const rotated = await this.sessions.rotate(req.cookies?.[COOKIE]);
    const user = await this.db.one('SELECT * FROM users WHERE id = $1 AND status = $2', [rotated.userId, 'active']);
    if (!user) throw unauthorized('Account is not active');
    res.cookie(COOKIE, rotated.refreshToken, cookieOptions());
    const claims = rotated.impersonatorId ? { imp: rotated.impersonatorId } : {};
    return this.accessResponse(user, rotated.sessionId, claims);
  }

  async logout(req, res) {
    await this.sessions.revokeByToken(req.cookies?.[COOKIE]);
    res.clearCookie(COOKIE, { path: '/api/v1/auth' });
    return { ok: true };
  }

  async forgotPassword(email) {
    const user = await this.db.one("SELECT * FROM users WHERE lower(email) = lower($1) AND status = 'active'", [email]);
    if (user) {
      const token = await this.createToken(user.id, 'reset', 3600000);
      const { html, text } = emailLayout({
        title: 'Reset your password', lines: ['Use the button below to choose a new password. The link works for one hour.'],
        button: { label: 'Reset password', url: `${config.appUrl}/reset-password?token=${token}` },
      });
      await this.mailer.send({ to: user.email, subject: 'Reset your Vigil password', text, html });
    }
    return { ok: true };
  }

  async resetPassword(token, password) {
    const userId = await this.consumeToken(token, 'reset');
    await this.db.updateRow('users', { id: userId }, { passwordHash: await hashPassword(password) });
    await this.sessions.revokeAll(userId);
    await this.audit.log({ userId }, 'auth.password_reset', 'user');
    return { ok: true };
  }

  async verifyEmail(token) {
    const userId = await this.consumeToken(token, 'verify');
    await this.db.updateRow('users', { id: userId }, { emailVerifiedAt: new Date() });
    return { ok: true };
  }

  async resendVerification(email) {
    const user = await this.db.one('SELECT * FROM users WHERE lower(email) = lower($1) AND email_verified_at IS NULL', [email]);
    if (user) await this.sendVerification(user);
    return { ok: true };
  }

  async google(req, res, idToken) {
    const { googleClientId } = { googleClientId: config.oauth.google.clientId };
    if (!googleClientId) throw badRequest('Google sign-in is not configured');
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    const info = await r.json();
    if (!r.ok || info.aud !== googleClientId || info.email_verified !== 'true') throw unauthorized('Google sign-in failed');
    let user = await this.db.one('SELECT * FROM users WHERE google_id = $1 OR lower(email) = lower($2) ORDER BY google_id NULLS LAST LIMIT 1', [info.sub, info.email]);
    if (!user) {
      if (!config.publicRegistration) throw forbidden('Registration is closed');
      user = await this.db.tx(async (tx) => {
        const u = await tx.insertRow('users', { email: info.email.toLowerCase(), name: info.name || info.email, googleId: info.sub, emailVerifiedAt: new Date() });
        await this.orgs.create({ id: u.id, email: u.email, timezone: 'UTC' }, `${u.name}'s workspace`, tx);
        return u;
      });
      user = await this.db.one('SELECT * FROM users WHERE id = $1', [user.id]);
    } else if (!user.google_id) {
      await this.db.updateRow('users', { id: user.id }, { googleId: info.sub, emailVerifiedAt: user.email_verified_at || new Date() });
    }
    if (user.totp_enabled) throw new AppError(401, 'TWO_FACTOR_REQUIRED', 'Use your password and authentication code to sign in');
    return this.issue(user, req, res);
  }

  async acceptInvitation(req, res, { token, name, password }) {
    const inv = await this.db.one('SELECT * FROM invitations WHERE token_hash = $1 AND accepted_at IS NULL AND expires_at > now()', [sha256(token)]);
    if (!inv) throw badRequest('This invitation is invalid or has expired');
    let user = await this.db.one('SELECT * FROM users WHERE lower(email) = lower($1)', [inv.email]);
    if (user && req.auth?.userId !== user.id) throw new AppError(401, 'LOGIN_REQUIRED', 'Sign in with the invited email to accept');
    if (!user) {
      if (!name || !password) throw badRequest('Name and password are required to create your account');
      user = await this.db.insertRow('users', { email: inv.email, name, passwordHash: await hashPassword(password), emailVerifiedAt: new Date() });
      user = await this.db.one('SELECT * FROM users WHERE id = $1', [user.id]);
    }
    await this.db.query('INSERT INTO memberships (org_id, user_id, role) VALUES ($1, $2, $3) ON CONFLICT (org_id, user_id) DO NOTHING', [inv.org_id, user.id, inv.role]);
    await this.db.query('UPDATE invitations SET accepted_at = now() WHERE id = $1', [inv.id]);
    await this.audit.log({ userId: user.id, orgId: inv.org_id, ip: req.ip }, 'invitation.accept', 'user', user.public_id);
    return req.auth ? { ok: true } : this.issue(user, req, res);
  }

  publicConfig() {
    return {
      registration: config.publicRegistration, emailVerification: config.emailVerificationRequired,
      googleClientId: config.oauth.google.clientId || null,
    };
  }
}

module.exports = { AuthService, toUserDto, COOKIE };
