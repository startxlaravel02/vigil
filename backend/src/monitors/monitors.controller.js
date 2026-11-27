const { Controller, Get, Post, Patch, Delete, Bind, Dependencies } = require('@nestjs/common');
const { z } = require('zod');
const { Auth, Perm, RateLimit } = require('../common/auth');
const { ZBody, ZQuery, uuidParam, intParam, strict } = require('../common/zod.pipe');
const { keysetQuery, timeRangeQuery } = require('../common/pagination');
const { listTypes } = require('../checks/registry');
const { MonitorsService } = require('./monitors.service');
const { MonitorActionsService } = require('./monitor-actions.service');
const { MonitorDataService } = require('./monitor-data.service');
const { createMonitor, updateMonitor, testMonitor, listQuery, bulk } = require('./monitors.schemas');

const resultsQuery = strict({ ...keysetQuery, from: timeRangeQuery.from, to: timeRangeQuery.to, ok: z.enum(['true', 'false']).transform((v) => v === 'true').optional() });
const rangeQuery = strict(timeRangeQuery);
const limitQuery = strict({ limit: z.coerce.number().int().min(1).max(100).default(20) });
const id = uuidParam('id');
const resultId = intParam('resultId');

@Controller('monitors')
@Dependencies(MonitorsService, MonitorActionsService, MonitorDataService)
class MonitorsController {
  constructor(monitors, actions, data) {
    Object.assign(this, { monitors, actions, data });
  }

  @Get() @Perm('view') @Bind(Auth(), ZQuery(listQuery))
  list(auth, q) { return this.monitors.list(auth, q); }

  @Get('types') @Perm('view')
  types() { return { data: listTypes() }; }

  @Get('tags') @Perm('view') @Bind(Auth())
  tags(auth) { return this.monitors.tags(auth); }

  @Post() @Perm('monitor.write') @Bind(Auth(), ZBody(createMonitor))
  create(auth, body) { return this.monitors.create(auth, body); }

  @Post('test') @Perm('monitor.write') @RateLimit('monitor-test', 20, 60) @Bind(Auth(), ZBody(testMonitor))
  test(auth, body) { return this.actions.test(auth, body); }

  @Post('bulk') @Perm('monitor.write') @Bind(Auth(), ZBody(bulk))
  bulk(auth, body) { return this.actions.bulk(auth, body); }

  @Get(':id') @Perm('view') @Bind(Auth(), id)
  get(auth, mid) { return this.monitors.get(auth, mid); }

  @Patch(':id') @Perm('monitor.write') @Bind(Auth(), id, ZBody(updateMonitor))
  update(auth, mid, body) { return this.monitors.update(auth, mid, body); }

  @Delete(':id') @Perm('monitor.write') @Bind(Auth(), id)
  remove(auth, mid) { return this.monitors.remove(auth, mid); }

  @Post(':id/pause') @Perm('monitor.write') @Bind(Auth(), id)
  pause(auth, mid) { return this.actions.setPaused(auth, mid, true); }

  @Post(':id/resume') @Perm('monitor.write') @Bind(Auth(), id)
  resume(auth, mid) { return this.actions.setPaused(auth, mid, false); }

  @Post(':id/check') @Perm('monitor.write') @RateLimit('check-now', 30, 60) @Bind(Auth(), id)
  check(auth, mid) { return this.actions.checkNow(auth, mid); }

  @Post(':id/reset-baseline') @Perm('monitor.write') @Bind(Auth(), id)
  resetBaseline(auth, mid) { return this.actions.resetBaseline(auth, mid); }

  @Get(':id/results') @Perm('view') @Bind(Auth(), id, ZQuery(resultsQuery))
  results(auth, mid, q) { return this.data.results(auth, mid, q); }

  @Get(':id/results/:resultId') @Perm('view') @Bind(Auth(), id, resultId)
  resultDetail(auth, mid, rid) { return this.data.resultDetail(auth, mid, rid); }

  @Get(':id/stats') @Perm('view') @Bind(Auth(), id, ZQuery(rangeQuery))
  stats(auth, mid, q) { return this.data.stats(auth, mid, q); }

  @Get(':id/series') @Perm('view') @Bind(Auth(), id, ZQuery(rangeQuery))
  series(auth, mid, q) { return this.data.series(auth, mid, q); }

  @Get(':id/metrics') @Perm('view') @Bind(Auth(), id, ZQuery(rangeQuery))
  metrics(auth, mid, q) { return this.data.metrics(auth, mid, q); }

  @Get(':id/state') @Perm('view') @Bind(Auth(), id)
  state(auth, mid) { return this.data.state(auth, mid); }

  @Get(':id/webpage-domains') @Perm('view') @Bind(Auth(), id, ZQuery(rangeQuery))
  webpageDomains(auth, mid, q) { return this.data.webpageDomainTrend(auth, mid, q); }

  @Get(':id/incidents') @Perm('view') @Bind(Auth(), id, ZQuery(limitQuery))
  incidents(auth, mid, q) { return this.data.incidents(auth, mid, q); }

  @Get(':id/uptime') @Perm('view') @Bind(Auth(), id)
  uptime(auth, mid) { return this.data.uptimeStrip(auth, mid, 90); }
}

module.exports = { MonitorsController };
