const { Module, Global } = require('@nestjs/common');
const { QueueService } = require('./queue.service');

@Global()
@Module({ providers: [QueueService], exports: [QueueService] })
class QueueModule {}

module.exports = { QueueModule };
