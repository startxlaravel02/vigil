const { Module, Global } = require('@nestjs/common');
const { AuditService } = require('./audit.service');
const { AuditController } = require('./audit.controller');

@Global()
@Module({ providers: [AuditService], controllers: [AuditController], exports: [AuditService] })
class AuditModule {}

module.exports = { AuditModule };
