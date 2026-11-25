const { Module } = require('@nestjs/common');
const { ReportsService } = require('./reports.service');
const { ReportsController } = require('./reports.controller');

@Module({ providers: [ReportsService], controllers: [ReportsController] })
class ReportsModule {}

module.exports = { ReportsModule };
