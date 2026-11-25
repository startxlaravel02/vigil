const { Module, Global } = require('@nestjs/common');
const { LimitsService } = require('./limits.service');
const { BillingService } = require('./billing.service');
const { BillingController } = require('./billing.controller');

@Global()
@Module({ providers: [LimitsService, BillingService], controllers: [BillingController], exports: [LimitsService, BillingService] })
class BillingModule {}

module.exports = { BillingModule };
