const { Module, Global } = require('@nestjs/common');
const { EventsService } = require('./events.service');
const { EventsController } = require('./events.controller');

@Global()
@Module({ providers: [EventsService], controllers: [EventsController], exports: [EventsService] })
class EventsModule {}

module.exports = { EventsModule };
