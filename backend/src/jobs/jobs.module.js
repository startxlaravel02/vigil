const { Module } = require('@nestjs/common');
const { OrgsModule } = require('../organizations/orgs.module');
const { MaintenanceJobsService } = require('./maintenance-jobs.service');

@Module({ imports: [OrgsModule], providers: [MaintenanceJobsService] })
class JobsModule {}

module.exports = { JobsModule };
