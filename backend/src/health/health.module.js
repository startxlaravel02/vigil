const { Module, Global } = require('@nestjs/common');
const { HealthController } = require('./health.controller');
const { ProcessHeartbeatService } = require('./process-heartbeat.service');

@Global()
@Module({ providers: [ProcessHeartbeatService], controllers: [HealthController], exports: [ProcessHeartbeatService] })
class HealthModule {}

module.exports = { HealthModule };
