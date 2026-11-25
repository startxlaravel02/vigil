const { Injectable, Dependencies } = require('@nestjs/common');
const { authenticator } = require('otplib');
const { DatabaseService } = require('../database/database.service');
const { encrypt, decrypt, sha256, randomToken } = require('../common/crypto');
const { badRequest } = require('../common/errors');
const { verifyPassword } = require('./password');

@Injectable()
@Dependencies(DatabaseService)
class TwoFaService {
  constructor(db) {
    this.db = db;
  }

  async setup(user) {
    const secret = authenticator.generateSecret();
    await this.db.updateRow('users', { id: user.id }, { totpSecretEnc: encrypt(secret), totpEnabled: false });
    return { secret, otpauthUrl: authenticator.keyuri(user.email, 'Vigil', secret) };
  }

  async enable(user, code) {
    const row = await this.db.one('SELECT totp_secret_enc FROM users WHERE id = $1', [user.id]);
    if (!row?.totp_secret_enc) throw badRequest('Start 2FA setup first');
    if (!authenticator.check(code, decrypt(row.totp_secret_enc))) throw badRequest('Invalid code');
    const codes = Array.from({ length: 8 }, () => `${randomToken(3)}-${randomToken(3)}`.toLowerCase());
    await this.db.updateRow('users', { id: user.id }, { totpEnabled: true, recoveryCodes: codes.map(sha256) });
    return { recoveryCodes: codes };
  }

  async disable(user, password, code) {
    const row = await this.db.one('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    if (row.password_hash && !(await verifyPassword(row.password_hash, password))) throw badRequest('Wrong password');
    if (!(await this.verify(user.id, code))) throw badRequest('Invalid code');
    await this.db.updateRow('users', { id: user.id }, { totpEnabled: false, totpSecretEnc: null, recoveryCodes: [] });
  }

  async verify(userId, code) {
    const row = await this.db.one('SELECT totp_secret_enc, recovery_codes FROM users WHERE id = $1', [userId]);
    if (!row?.totp_secret_enc || !code) return false;
    if (authenticator.check(String(code), decrypt(row.totp_secret_enc))) return true;
    const hash = sha256(String(code).toLowerCase());
    if (!row.recovery_codes.includes(hash)) return false;
    await this.db.updateRow('users', { id: userId }, { recoveryCodes: row.recovery_codes.filter((h) => h !== hash) });
    return true;
  }
}

module.exports = { TwoFaService };
