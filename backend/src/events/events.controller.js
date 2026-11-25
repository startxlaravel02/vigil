const { Controller, Get, Bind, Dependencies, Res } = require('@nestjs/common');
const { Perm, Auth } = require('../common/auth');
const { EventsService } = require('./events.service');

@Controller('events')
@Dependencies(EventsService)
class EventsController {
  constructor(events) {
    this.events = events;
  }

  @Get()
  @Perm('view')
  @Bind(Auth(), Res())
  stream(auth, res) {
    this.events.subscribe(auth.orgId, res);
  }
}

module.exports = { EventsController };
