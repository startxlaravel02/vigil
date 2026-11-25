const { Module } = require('@nestjs/common');
const { OverviewService } = require('./overview.service');
const { OverviewController } = require('./overview.controller');

@Module({ providers: [OverviewService], controllers: [OverviewController] })
class OverviewModule {}

module.exports = { OverviewModule };
