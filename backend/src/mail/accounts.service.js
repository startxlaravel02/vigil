const { Injectable, Dependencies } = require('@nestjs/common');
const { ImapFlow } = require('imapflow');
const nodemailer = require('nodemailer');
const { DatabaseService } = require('../database/database.service');
const { AuditService } = require('../audit/audit.service');
const { LimitsService } = require('../billing/limits.service');
const { encryptJson, decryptJson, randomToken } = require('../common/crypto');
const { notFound, forbidden, validationFailed, conflict } = require('../common/errors');
const { can } = require('../common/auth');
const config = require('../config');

const dto = (r, members) => ({
  id: r.public_id, provider: r.provider, email: r.email, displayName: r.display_name, color: r.color, signature: r.signature, aliases: r.aliases, authType: r.auth_type,
  settings: r.settings, restricted: r.restricted, status: r.status, syncError: r.sync_error, lastSyncAt: r.last_sync_at, syncLagMs: r.sync_lag_ms,
  unread: r.unread ?? 0, memberIds: members || undefined, createdAt: r.created_at,
});

@Injectable()
@Dependencies(DatabaseService, AuditService, LimitsService)
class MailAccountsService {
  constructor(db, audit, limits) {
    Object.assign(this, { db, audit, limits });
  }

  // Restricted mailboxes are only visible to listed members and org admins
  visibleSql(auth) {
    return can(auth.role, 'org.admin') ? '' : ` AND (a.restricted = false OR EXISTS (SELECT 1 FROM mail_account_members mm WHERE mm.account_id = a.id AND mm.user_id = ${Number(auth.userId)}))`;
  }

  async list(auth) {
    const rows = await this.db.query(
      `SELECT a.*, (SELECT count(*)::int FROM mail_messages m JOIN mail_folders f ON f.id = m.folder_id WHERE m.account_id = a.id AND f.role = 'inbox' AND NOT m.is_read) AS unread
       FROM mail_accounts a WHERE a.org_id = $1 ${this.visibleSql(auth)} ORDER BY a.email`, [auth.orgId]);
    return { data: rows.map((r) => dto(r)) };
  }

  async row(auth, publicId) {
    const r = await this.db.one(`SELECT a.* FROM mail_accounts a WHERE a.org_id = $1 AND a.public_id = $2 ${this.visibleSql(auth)}`, [auth.orgId, publicId]);
    if (!r) throw notFound('Mailbox');
    return r;
  }

  async get(auth, publicId) {
    const r = await this.row(auth, publicId);
    const members = (await this.db.query('SELECT u.public_id FROM mail_account_members m JOIN users u ON u.id = m.user_id WHERE m.account_id = $1', [r.id])).map((m) => m.public_id);
    return dto(r, members);
  }

  imapOptions(settings, credentials) {
    return {
      host: settings.imap.host, port: settings.imap.port, secure: settings.imap.secure,
      auth: credentials.accessToken ? { user: settings.imap.user || credentials.user, accessToken: credentials.accessToken } : { user: settings.imap.user, pass: credentials.password },
      logger: false, socketTimeout: 20000, greetingTimeout: 15000,
    };
  }

  smtpTransport(settings, credentials) {
    return nodemailer.createTransport({
      host: settings.smtp.host, port: settings.smtp.port, secure: settings.smtp.secure,
      auth: credentials.accessToken ? { type: 'OAuth2', user: settings.smtp.user || credentials.user, accessToken: credentials.accessToken } : { user: settings.smtp.user, pass: credentials.password },
      connectionTimeout: 15000,
    });
  }

  async test(settings, credentials) {
    if (settings.demo) return { imap: true, smtp: true };
    const out = { imap: false, smtp: false };
    const client = new ImapFlow(this.imapOptions(settings, credentials));
    try {
      await client.connect();
      out.imap = true;
      await client.logout();
    } catch (err) {
      out.imapError = String(err.response || err.message).slice(0, 200);
    }
    try {
      await this.smtpTransport(settings, credentials).verify();
      out.smtp = true;
    } catch (err) {
      out.smtpError = String(err.message).slice(0, 200);
    }
    return out;
  }

  async create(auth, body) {
    await this.limits.assertCan(auth.orgId, 'mailboxes');
    const dup = await this.db.one('SELECT id FROM mail_accounts WHERE org_id = $1 AND email = $2', [auth.orgId, body.email.toLowerCase()]);
    if (dup) throw conflict('This mailbox is already connected');
    const credentials = body.credentials || {};
    if (body.verify !== false) {
      const result = await this.test(body.settings, credentials);
      if (!result.imap || !result.smtp) throw validationFailed([{ path: result.imap ? 'settings.smtp' : 'settings.imap', message: result.imapError || result.smtpError || 'Connection failed' }]);
    }
    const row = await this.db.insertRow('mail_accounts', {
      orgId: auth.orgId, provider: body.provider, email: body.email.toLowerCase(), displayName: body.displayName || null, color: body.color || '#3b5bdb', signature: body.signature || null,
      aliases: body.aliases || [], authType: credentials.accessToken || credentials.refreshToken ? 'oauth2' : 'password', settings: body.settings, credentialsEnc: encryptJson(credentials),
      restricted: false, status: body.settings.demo ? 'connected' : 'connecting',
    });
    await this.db.tx(async (tx) => {
      const m = await tx.insertRow('monitors', {
        orgId: auth.orgId, projectId: await this.defaultProject(tx, auth.orgId), type: 'mailbox_sync', name: `Mailbox ${body.email}`, config: {}, intervalSec: 60, timeoutMs: 10000,
        failureThreshold: 1, recoveryThreshold: 1, confirm: false, isSystem: true, secretToken: randomToken(16), thresholds: [], tags: [],
      });
      await tx.insertRow('monitor_state', { monitorId: m.id, orgId: auth.orgId });
      await tx.query('UPDATE mail_accounts SET monitor_id = $2 WHERE id = $1', [row.id, m.id]);
    });
    await this.audit.log(auth, 'mailbox.connect', 'mailbox', row.publicId, { email: body.email });
    return this.get(auth, row.publicId);
  }

  async defaultProject(tx, orgId) {
    const p = await tx.one('SELECT id FROM projects WHERE org_id = $1 ORDER BY id LIMIT 1', [orgId]);
    return p.id;
  }

  async update(auth, publicId, body) {
    const r = await this.row(auth, publicId);
    const patch = { displayName: body.displayName, color: body.color, signature: body.signature, aliases: body.aliases, restricted: body.restricted };
    if (body.settings) patch.settings = body.settings;
    if (body.credentials) patch.credentialsEnc = encryptJson({ ...decryptJson(r.credentials_enc), ...body.credentials });
    if (body.credentials || body.settings) patch.status = r.settings.demo ? 'connected' : 'connecting';
    await this.db.updateRow('mail_accounts', { id: r.id }, patch);
    if (body.memberIds) {
      if (!can(auth.role, 'org.admin')) throw forbidden('Only admins can change mailbox access');
      await this.db.query('DELETE FROM mail_account_members WHERE account_id = $1', [r.id]);
      for (const uid of body.memberIds) {
        const u = await this.db.one('SELECT u.id FROM users u JOIN memberships m ON m.user_id = u.id WHERE u.public_id = $1 AND m.org_id = $2', [uid, auth.orgId]);
        if (u) await this.db.query('INSERT INTO mail_account_members (account_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [r.id, u.id]);
      }
    }
    await this.audit.log(auth, 'mailbox.update', 'mailbox', publicId);
    return this.get(auth, publicId);
  }

  async remove(auth, publicId) {
    const r = await this.row(auth, publicId);
    await this.db.tx(async (tx) => {
      await tx.query('DELETE FROM mail_accounts WHERE id = $1', [r.id]);
      if (r.monitor_id) await tx.query('DELETE FROM monitors WHERE id = $1', [r.monitor_id]);
    });
    await this.audit.log(auth, 'mailbox.delete', 'mailbox', publicId, { email: r.email });
    return { ok: true };
  }

  async folders(auth, publicId) {
    const r = await this.row(auth, publicId);
    const rows = await this.db.query(
      `SELECT f.path, f.role, (SELECT count(*)::int FROM mail_messages m WHERE m.folder_id = f.id AND NOT m.is_read) AS unread FROM mail_folders f WHERE f.account_id = $1 ORDER BY f.role NULLS LAST, f.path`, [r.id]);
    return { data: rows };
  }

  oauthConfig(provider) {
    const redirectUri = `${config.appUrl}/mail/oauth/callback`;
    if (provider === 'google' && config.oauth.google.clientId) {
      return { ...config.oauth.google, redirectUri, token: 'https://oauth2.googleapis.com/token', auth: 'https://accounts.google.com/o/oauth2/v2/auth', scope: 'https://mail.google.com/ email', host: ['imap.gmail.com', 'smtp.gmail.com'] };
    }
    if (provider === 'microsoft' && config.oauth.microsoft.clientId) {
      const tenant = config.oauth.microsoft.tenant || 'common';
      return {
        ...config.oauth.microsoft, redirectUri, token: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/token`, auth: `https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`,
        scope: 'offline_access https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send', host: ['outlook.office365.com', 'smtp.office365.com'],
      };
    }
    throw validationFailed([{ path: 'provider', message: `${provider} sign-in is not configured on this server` }]);
  }

  oauthUrl(provider) {
    const c = this.oauthConfig(provider);
    const q = new URLSearchParams({ client_id: c.clientId, redirect_uri: c.redirectUri, response_type: 'code', scope: c.scope, access_type: 'offline', prompt: 'consent', state: randomToken(8) });
    return { url: `${c.auth}?${q}` };
  }

  async tokenRequest(c, params) {
    const res = await fetch(c.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: c.clientId, client_secret: c.clientSecret, ...params }) });
    const json = await res.json();
    if (!res.ok) throw validationFailed([{ path: 'code', message: json.error_description || json.error || 'Sign-in failed' }]);
    return { accessToken: json.access_token, refreshToken: json.refresh_token, expiresAt: Date.now() + (json.expires_in || 3600) * 1000 };
  }

  // Exchanges the code from the provider redirect; the browser then creates the mailbox with the returned settings
  async oauthExchange(provider, code) {
    const c = this.oauthConfig(provider);
    const tokens = await this.tokenRequest(c, { code, grant_type: 'authorization_code', redirect_uri: c.redirectUri });
    const me = provider === 'google'
      ? await (await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { authorization: `Bearer ${tokens.accessToken}` } })).json()
      : await (await fetch('https://graph.microsoft.com/v1.0/me', { headers: { authorization: `Bearer ${tokens.accessToken}` } })).json();
    const email = (me.email || me.mail || me.userPrincipalName || '').toLowerCase();
    return {
      email, credentials: { ...tokens, user: email },
      settings: { imap: { host: c.host[0], port: 993, secure: true, user: email }, smtp: { host: c.host[1], port: provider === 'google' ? 465 : 587, secure: provider === 'google', user: email } },
    };
  }

  // Refreshes OAuth access tokens a minute before they expire
  async credentialsFor(account) {
    const creds = decryptJson(account.credentials_enc);
    if (!creds.refreshToken || creds.expiresAt > Date.now() + 60000) return creds;
    const provider = account.settings.imap.host.includes('gmail') ? 'google' : 'microsoft';
    const fresh = await this.tokenRequest(this.oauthConfig(provider), { refresh_token: creds.refreshToken, grant_type: 'refresh_token' });
    const next = { ...creds, ...fresh, refreshToken: fresh.refreshToken || creds.refreshToken };
    await this.db.query('UPDATE mail_accounts SET credentials_enc = $2 WHERE id = $1', [account.id, encryptJson(next)]);
    return next;
  }
}

module.exports = { MailAccountsService, dto };
