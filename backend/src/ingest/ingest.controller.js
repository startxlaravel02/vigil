const { Controller, Get, Post, Options, Bind, Dependencies, HttpCode, Param } = require('@nestjs/common');
const { z } = require('zod');
const { Public, RateLimit, Req } = require('../common/auth');
const { ZBody, ZQuery, strict } = require('../common/zod.pipe');
const { badRequest } = require('../common/errors');
const { IngestService } = require('./ingest.service');
const { parsePrometheus, parseOtlp } = require('./parsers');

const hbQuery = strict({ status: z.enum(['ok', 'fail']).optional(), msg: z.string().max(300).optional(), duration: z.coerce.number().min(0).optional() });
const rumBody = z.object({
  page: z.string().max(300).optional(), lcp: z.number().optional(), cls: z.number().optional(), inp: z.number().optional(), error: z.boolean().optional(),
}).passthrough();

@Controller('ingest')
@Dependencies(IngestService)
class IngestController {
  constructor(ingest) {
    this.ingest = ingest;
  }

  @Public() @HttpCode(200) @RateLimit('hb', 600, 60) @Get('heartbeat/:token')
  @Bind(Param('token'), ZQuery(hbQuery))
  heartbeatGet(token, q) { return this.ingest.heartbeat(token, { ok: q.status !== 'fail', message: q.msg, durationMs: q.duration }); }

  @Public() @HttpCode(200) @RateLimit('hb', 600, 60) @Post('heartbeat/:token')
  @Bind(Param('token'), ZQuery(hbQuery))
  heartbeatPost(token, q) { return this.ingest.heartbeat(token, { ok: q.status !== 'fail', message: q.msg, durationMs: q.duration }); }

  @Public() @HttpCode(200) @RateLimit('hb', 600, 60) @Post('heartbeat/:token/fail')
  @Bind(Param('token'), ZQuery(strict({ msg: z.string().max(300).optional() })))
  heartbeatFail(token, q) { return this.ingest.heartbeat(token, { ok: false, message: q.msg }); }

  @Public() @HttpCode(200) @RateLimit('metrics', 300, 60) @Post('metrics/:token')
  @Bind(Param('token'), Req())
  metrics(token, req) {
    const body = req.body;
    if (typeof body === 'string') return this.ingest.metrics(token, parsePrometheus(body));
    if (!body || typeof body !== 'object') throw badRequest('Send JSON {"metrics": {...}} or Prometheus text');
    return this.ingest.metrics(token, body.metrics || body, { host: body.host });
  }

  @Public() @HttpCode(200) @RateLimit('metrics', 300, 60) @Post('otlp/:token/v1/metrics')
  @Bind(Param('token'), Req())
  otlp(token, req) { return this.ingest.metrics(token, parseOtlp(req.body || {})); }

  @Public() @HttpCode(200) @RateLimit('rum', 3000, 60) @Post('rum/:token')
  @Bind(Param('token'), Req(), ZBody(rumBody))
  rum(token, req, body) { return this.ingest.rumBeacon(token, req.headers.origin, body); }

  @Public() @HttpCode(204) @Options('rum/:token')
  preflight() { return ''; }
}

module.exports = { IngestController };
