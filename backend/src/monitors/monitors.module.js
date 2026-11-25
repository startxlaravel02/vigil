const { Module } = require('@nestjs/common');
const { MonitorsService } = require('./monitors.service');
const { MonitorActionsService } = require('./monitor-actions.service');
const { MonitorDataService } = require('./monitor-data.service');
const { MonitorExtrasService } = require('./extras.service');
const { MonitorExtrasController } = require('./extras.controller');
const { MonitorsController } = require('./monitors.controller');

@Module({
  providers: [MonitorsService, MonitorActionsService, MonitorDataService, MonitorExtrasService],
  controllers: [MonitorsController, MonitorExtrasController],
  exports: [MonitorsService],
})
class MonitorsModule {}

module.exports = { MonitorsModule };
