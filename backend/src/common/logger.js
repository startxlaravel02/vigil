const pino = require('pino');
const config = require('../config');

const logger = pino({
  level: config.isTest ? 'silent' : config.logLevel,
  redact: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.token', '*.secret'],
  transport: config.isProd ? undefined : { target: 'pino/file', options: { destination: 1 } },
});

module.exports = { logger };
