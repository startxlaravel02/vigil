const { Module, Global } = require('@nestjs/common');
const { LimitsService } = require('./limits.service');

@Global()
@Module({ providers: [LimitsService], exports: [LimitsService] })
class BillingModule {}

module.exports = { BillingModule };
