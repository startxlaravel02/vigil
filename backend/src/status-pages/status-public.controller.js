const { Controller, Get, Post, Bind, Dependencies, Param, Req, Header } = require('@nestjs/common');
const { z } = require('zod');
const { Public, RateLimit } = require('../common/auth');
const { ZBody, strict } = require('../common/zod.pipe');
const { StatusPublicService } = require('./status-public.service');

@Controller('public')
@Dependencies(StatusPublicService)
class StatusPublicController {
  constructor(svc) {
    this.svc = svc;
  }

  @Public() @RateLimit('public-status', 300, 60) @Get('status-by-host')
  @Bind(Req())
  byHost(req) { return this.svc.byHost(req.headers['x-forwarded-host'] || req.query.host || req.headers.host); }

  @Public() @RateLimit('public-status', 300, 60) @Get('status/:slug')
  @Bind(Param('slug'))
  bySlug(slug) { return this.svc.bySlug(slug); }

  @Public() @RateLimit('subscribe', 10, 600) @Post('status/:slug/subscribe')
  @Bind(Param('slug'), ZBody(strict({ email: z.string().email().max(200) })))
  subscribe(slug, body) { return this.svc.subscribe(slug, body.email); }

  @Public() @Get('status-confirm/:token')
  @Bind(Param('token'))
  confirm(token) { return this.svc.confirm(token); }

  @Public() @Get('status-unsubscribe/:token')
  @Bind(Param('token'))
  unsubscribe(token) { return this.svc.unsubscribe(token); }

  @Public() @RateLimit('badge', 300, 60) @Get('badge/:id/:kind')
  @Header('Content-Type', 'image/svg+xml') @Header('Cache-Control', 'public, max-age=60')
  @Bind(Param('id'), Param('kind'))
  badge(id, kind) { return this.svc.badge(id.replace(/\.svg$/, ''), kind.replace(/\.svg$/, '')); }
}

module.exports = { StatusPublicController };
