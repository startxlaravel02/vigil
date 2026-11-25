const jwt = require('jsonwebtoken');
const config = require('../config');
const { unauthorized } = require('../common/errors');

const signAccess = (payload) => jwt.sign(payload, config.jwt.secret, { expiresIn: config.jwt.accessTtlSec });

function verifyAccess(token) {
  try {
    return jwt.verify(token, config.jwt.secret);
  } catch {
    throw unauthorized('Access token expired or invalid');
  }
}

module.exports = { signAccess, verifyAccess };
