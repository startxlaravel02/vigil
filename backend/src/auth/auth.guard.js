const { Injectable, Dependencies } = require('@nestjs/common');
const { Reflector } = require('@nestjs/core');
const { DatabaseService } = require('../database/database.service');
const { sha256 } = require('../common/crypto');
const { unauthorized, forbidden, tooMany, AppError } = require('../common/errors');
const { can, isRead } = require('../common/auth');
const { hit } = require('../common/rate-limit');
const { verifyAccess } = require('./tokens');

const TTL_MS = 10000;
const DEFAULT_LIMIT = { max: 600, windowSec: 60 };

class TtlCache {
  constructor() { this.map = new Map(); }
  async get(key, loader) {
    const hitEntry = this.map.get(key);
    if (hitEntry && hitEntry.exp > Date.now()) return hitEntry.value;
    const value = await loader();
    this.map.set(key, { value, exp: Date.now() + TTL_MS });
    if (this.map.size > 5000) this.map.clear();
    return value;
  }
}

@Injectable()
@Dependencies(Reflector, DatabaseService)
class AuthGuard {
  constructor(reflector, db) {
    this.reflector = reflector;
    this.db = db;
    this.cache = new TtlCache();
    this.touched = new Map();
  }

  meta(key, ctx) {
    return this.reflector.getAllAndOverride(key, [ctx.getHandler(), ctx.getClass()]);
  }

  limit(req, res, rule, identity) {
    const r = hit(`${rule.name || 'api'}:${identity}`, rule.max, rule.windowSec);
    res.set({ 'X-RateLimit-Limit': r.limit, 'X-RateLimit-Remaining': r.remaining, 'X-RateLimit-Reset': Math.ceil(r.resetAt / 1000) });
    if (!r.allowed) throw tooMany();
  }

  async canActivate(ctx) {
    const http = ctx.switchToHttp();
    const req = http.getRequest();
    const res = http.getResponse();
    const rule = this.meta('rateLimit', ctx);
    const ip = req.ip;
    if (rule) this.limit(req, res, rule, ip);

    if (this.meta('public', ctx)) {
      if (!rule) this.limit(req, res, { name: 'public', ...DEFAULT_LIMIT }, ip);
      return true;
    }

    const token = this.extractToken(req);
    if (!token) throw unauthorized();
    const auth = token.startsWith('vgl_') ? await this.fromApiKey(token) : await this.fromJwt(token);
    auth.ip = ip;
    req.auth = auth;
    this.limit(req, res, { name: 'api', ...DEFAULT_LIMIT }, auth.via === 'apikey' ? auth.apiKeyId : `u${auth.userId}`);

    if (this.meta('staff', ctx)) {
      if (!auth.isStaff) throw forbidden('Staff access required');
      return true;
    }
    if (this.meta('noOrg', ctx)) return true;

    await this.attachOrg(auth, req);
    const perm = this.meta('perm', ctx) || 'org.admin';
    if (auth.via === 'apikey') this.checkScope(auth, perm);
    if (!can(auth.role, perm)) throw forbidden();
    if (auth.enforce2fa && !auth.totpEnabled && auth.via === 'jwt') {
      throw new AppError(403, 'TWO_FACTOR_REQUIRED', 'This organisation requires two-factor authentication. Enable it in your profile.');
    }
    return true;
  }

  extractToken(req) {
    const header = req.headers.authorization;
    if (header?.startsWith('Bearer ')) return header.slice(7).trim();
    if (req.path.endsWith('/events') && typeof req.query.token === 'string') return req.query.token;
    return null;
  }

  checkScope(auth, perm) {
    const needed = isRead(perm) ? 'read' : 'write';
    if (!auth.scopes.includes(needed) && !(needed === 'read' && auth.scopes.includes('write'))) throw forbidden(`API key needs the "${needed}" scope`);
    if (perm.startsWith('org.')) throw forbidden('API keys cannot manage the organisation');
  }

  async fromJwt(token) {
    const payload = verifyAccess(token);
    const user = await this.cache.get(`u${payload.uid}`, () => this.db.one('SELECT id, status, is_staff, totp_enabled FROM users WHERE id = $1', [payload.uid]));
    if (!user || user.status !== 'active') throw unauthorized('Account is not active');
    const session = await this.cache.get(`s${payload.sid}`, () => this.db.one('SELECT revoked_at, expires_at FROM sessions WHERE id = $1', [payload.sid]));
    if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) throw unauthorized('Session ended');
    return {
      via: 'jwt', userId: user.id, sessionId: payload.sid, isStaff: user.is_staff, totpEnabled: user.totp_enabled,
      impersonatorId: payload.imp || null, impersonatedOrgId: payload.org || null,
    };
  }

  async fromApiKey(token) {
    const hash = sha256(token);
    const key = await this.cache.get(`k${hash}`, () => this.db.one(
      `SELECT k.id, k.org_id, k.scopes, k.revoked_at, o.public_id AS org_public_id, o.deleted_at
       FROM api_keys k JOIN organizations o ON o.id = k.org_id WHERE k.key_hash = $1`, [hash]));
    if (!key || key.revoked_at || key.deleted_at) throw unauthorized('Invalid API key');
    this.touchKey(key.id);
    return {
      via: 'apikey', apiKeyId: key.id, userId: null, orgId: key.org_id, orgPublicId: key.org_public_id,
      role: 'admin', scopes: key.scopes, projectScope: null, isStaff: false,
    };
  }

  touchKey(id) {
    const last = this.touched.get(id) || 0;
    if (Date.now() - last < 60000) return;
    this.touched.set(id, Date.now());
    this.db.query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [id]).catch(() => {});
  }

  async attachOrg(auth, req) {
    if (auth.via === 'apikey') return;
    const orgPublicId = req.headers['x-org-id'] || req.query.org || null;
    const m = await this.cache.get(`m${auth.userId}:${orgPublicId}`, () => this.db.one(
      `SELECT m.org_id, m.role, m.project_scope, o.public_id AS org_public_id, o.enforce_2fa
       FROM memberships m JOIN organizations o ON o.id = m.org_id
       WHERE m.user_id = $1 AND o.deleted_at IS NULL ${orgPublicId ? 'AND o.public_id = $2' : ''}
       ORDER BY m.created_at LIMIT 1`, orgPublicId ? [auth.userId, orgPublicId] : [auth.userId]));
    if (!m) {
      if (auth.isStaff && auth.impersonatedOrgId) return this.attachImpersonated(auth);
      throw forbidden('You are not a member of this organisation');
    }
    Object.assign(auth, {
      orgId: m.org_id, orgPublicId: m.org_public_id, role: m.role, projectScope: m.project_scope, enforce2fa: m.enforce_2fa,
    });
  }

  async attachImpersonated(auth) {
    const o = await this.db.one('SELECT id, public_id FROM organizations WHERE id = $1', [auth.impersonatedOrgId]);
    Object.assign(auth, { orgId: o.id, orgPublicId: o.public_id, role: 'owner', projectScope: null });
  }
}

module.exports = { AuthGuard };
