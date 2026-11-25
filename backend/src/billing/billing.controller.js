const { Controller, Get, Post, Bind, Dependencies, Headers, HttpCode } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm, Public, Req } = require('../common/auth');
const { ZBody, strict } = require('../common/zod.pipe');
const { BillingService } = require('./billing.service');

@Controller('billing')
@Dependencies(BillingService)
class BillingController {
  constructor(svc) {
    this.svc = svc;
  }

  @Get('plans') @Public()
  plans() { return this.svc.plans(); }

  @Get() @Perm('view') @Bind(Auth())
  overview(auth) { return this.svc.overview(auth); }

  @Post('change-plan') @Perm('org.owner') @Bind(Auth(), ZBody(strict({ plan: z.string().max(30) })))
  change(auth, body) { return this.svc.changePlan(auth, body.plan); }

  @Post('portal') @Perm('org.owner') @Bind(Auth())
  portal(auth) { return this.svc.portal(auth); }

  @Post('webhook') @Public() @HttpCode(200) @Bind(Req(), Headers('stripe-signature'))
  webhook(req, signature) { return this.svc.webhook(req.rawBody, signature); }
}

module.exports = { BillingController };
