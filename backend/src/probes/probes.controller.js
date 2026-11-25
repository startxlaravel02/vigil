const { Controller, Get, Post, Patch, Delete, Bind, Dependencies, Headers } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm, Public, RateLimit } = require('../common/auth');
const { ZBody, uuidParam, strict } = require('../common/zod.pipe');
const { ProbesService } = require('./probes.service');

const create = strict({ name: z.string().trim().min(1).max(60), region: z.string().max(60).optional(), allowPrivate: z.boolean().optional() });
const update = strict({ name: z.string().trim().min(1).max(60).optional(), region: z.string().max(60).nullable().optional() });
const poll = strict({ max: z.number().int().min(1).max(20).default(5), version: z.string().max(30).optional() });
const result = z.object({ ok: z.boolean(), message: z.string().max(1000).optional() }).passthrough();
const submit = strict({ jobId: z.string().max(60).optional(), monitorId: z.string().uuid(), confirm: z.boolean().optional(), result });
const id = uuidParam('id');

@Controller()
@Dependencies(ProbesService)
class ProbesController {
  constructor(svc) {
    this.svc = svc;
  }

  @Get('locations') @Perm('view') @Bind(Auth())
  list(auth) { return this.svc.list(auth); }

  @Post('locations') @Perm('org.admin') @Bind(Auth(), ZBody(create))
  create(auth, body) { return this.svc.create(auth, body); }

  @Patch('locations/:id') @Perm('org.admin') @Bind(Auth(), id, ZBody(update))
  update(auth, lid, body) { return this.svc.update(auth, lid, body); }

  @Post('locations/:id/rotate-token') @Perm('org.admin') @Bind(Auth(), id)
  rotate(auth, lid) { return this.svc.rotate(auth, lid); }

  @Delete('locations/:id') @Perm('org.admin') @Bind(Auth(), id)
  remove(auth, lid) { return this.svc.remove(auth, lid); }

  @Public() @RateLimit('probe', 1200, 60) @Post('probe/jobs/poll')
  @Bind(Headers('authorization'), ZBody(poll))
  async poll(authHeader, body) {
    const loc = await this.svc.authenticate(authHeader, body.version);
    return this.svc.poll(loc, body.max);
  }

  @Public() @RateLimit('probe', 1200, 60) @Post('probe/results')
  @Bind(Headers('authorization'), ZBody(submit))
  async submit(authHeader, body) {
    const loc = await this.svc.authenticate(authHeader);
    return this.svc.submit(loc, body);
  }
}

module.exports = { ProbesController };
