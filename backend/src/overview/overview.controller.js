const { Controller, Get, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm } = require('../common/auth');
const { ZQuery, strict } = require('../common/zod.pipe');
const { OverviewService } = require('./overview.service');

const scope = strict({ projectId: z.string().uuid().optional(), range: z.enum(['24h', '7d', '30d', '90d']).default('24h') });

@Controller('overview')
@Dependencies(OverviewService)
class OverviewController {
  constructor(o) {
    this.o = o;
  }

  @Get('summary') @Perm('view') @Bind(Auth(), ZQuery(scope))
  summary(auth, q) { return this.o.summary(auth, q); }

  @Get('response-times') @Perm('view') @Bind(Auth(), ZQuery(scope))
  responseTimes(auth, q) { return this.o.responseTimes(auth, q); }

  @Get('needs-attention') @Perm('view') @Bind(Auth(), ZQuery(scope))
  attention(auth, q) { return this.o.needsAttention(auth, q); }

  @Get('uptime-strips') @Perm('view') @Bind(Auth(), ZQuery(scope))
  strips(auth, q) { return this.o.uptimeStrips(auth, q); }

  @Get('slowest') @Perm('view') @Bind(Auth(), ZQuery(scope))
  slowest(auth, q) { return this.o.slowest(auth, q); }

  @Get('failures') @Perm('view') @Bind(Auth(), ZQuery(scope))
  failures(auth, q) { return this.o.failures(auth, q); }

  @Get('expiring') @Perm('view') @Bind(Auth(), ZQuery(scope))
  expiring(auth, q) { return this.o.expiring(auth, q); }

  @Get('incident-timeline') @Perm('view') @Bind(Auth(), ZQuery(scope))
  timeline(auth, q) { return this.o.incidentTimeline(auth, q); }

  @Get('recent-incidents') @Perm('view') @Bind(Auth(), ZQuery(scope))
  recent(auth, q) { return this.o.recentIncidents(auth, q); }

  @Get('rum') @Perm('view') @Bind(Auth(), ZQuery(scope))
  rum(auth, q) { return this.o.rum(auth, q); }

  @Get('mailbox') @Perm('view') @Bind(Auth())
  mailbox(auth) { return this.o.mailbox(auth); }
}

module.exports = { OverviewController };
