const { Module } = require('@nestjs/common');
const { AdminService } = require('./admin.service');
const { AdminController } = require('./admin.controller');
const { HealthModule } = require('../health/health.module');

@Module({ imports: [HealthModule], providers: [AdminService], controllers: [AdminController] })
class AdminModule {}

module.exports = { AdminModule };
