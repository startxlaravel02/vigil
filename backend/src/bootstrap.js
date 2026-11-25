const crypto = require('crypto');
const { NestFactory } = require('@nestjs/core');
const express = require('express');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const config = require('./config');
const { logger } = require('./common/logger');

function requestLogger(req, res, next) {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  res.setHeader('x-request-id', req.id);
  const started = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - started) / 1e6;
    if (req.path === '/health') return;
    logger.info({ reqId: req.id, orgId: req.auth?.orgId, method: req.method, path: req.path, status: res.statusCode, ms: Math.round(ms) }, 'request');
  });
  next();
}

async function createApi(AppModule) {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'], bodyParser: false });
  app.setGlobalPrefix('api/v1', { exclude: ['health', 'metrics'] });
  app.set('trust proxy', 1);
  app.use(requestLogger);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cookieParser());
  const keepRaw = (req, _res, buf) => { req.rawBody = buf; };
  app.use('/api/v1/mail/attachments', express.raw({ type: '*/*', limit: '26mb' }));
  app.use(express.json({ limit: '1mb', verify: keepRaw, type: ['application/json', 'application/*+json'] }));
  app.use(express.text({ limit: '1mb', type: ['text/plain'] }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cors((req, cb) => {
    const open = /^\/api\/v1\/(ingest|public)\//.test(req.path);
    const allowed = !req.headers.origin || config.corsOrigins.includes(req.headers.origin);
    cb(null, {
      origin: open ? '*' : allowed,
      credentials: !open,
      exposedHeaders: ['X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'X-Request-Id'],
    });
  }));
  require('./docs/openapi').mount(app);
  return app;
}

async function start() {
  const { AppModule } = require('./app.module');
  const isApi = config.hasRole('api');
  const app = isApi ? await createApi(AppModule) : await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  app.enableShutdownHooks();
  if (isApi) {
    await app.listen(config.port);
  }
  logger.info({ roles: config.roles, port: isApi ? config.port : undefined }, 'vigil started');
  return app;
}

module.exports = { start };
