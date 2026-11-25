const { Module } = require('@nestjs/common');
const { StatusPagesService } = require('./status-pages.service');
const { StatusIncidentsService } = require('./status-incidents.service');
const { StatusPublicService } = require('./status-public.service');
const { StatusPagesController } = require('./status-pages.controller');
const { StatusPublicController } = require('./status-public.controller');

@Module({
  providers: [StatusPagesService, StatusIncidentsService, StatusPublicService],
  controllers: [StatusPagesController, StatusPublicController],
})
class StatusPagesModule {}

module.exports = { StatusPagesModule };
