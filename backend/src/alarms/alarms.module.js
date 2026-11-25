const { Module, Global } = require('@nestjs/common');
const { AlarmsService } = require('./alarms.service');
const { IncidentsService } = require('./incidents.service');
const { IncidentsApiService } = require('./incidents-api.service');
const { IncidentsController } = require('./incidents.controller');
const { MaintenanceApiService } = require('../maintenance/maintenance-api.service');
const { MaintenanceController } = require('../maintenance/maintenance.controller');
const { MaintenanceService } = require('../maintenance/maintenance.service');

@Global()
@Module({
  providers: [AlarmsService, IncidentsService, IncidentsApiService, MaintenanceService, MaintenanceApiService],
  controllers: [IncidentsController, MaintenanceController],
  exports: [AlarmsService, IncidentsService, IncidentsApiService, MaintenanceService],
})
class AlarmsModule {}

module.exports = { AlarmsModule };
