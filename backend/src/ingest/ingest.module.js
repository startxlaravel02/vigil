const { Module } = require('@nestjs/common');
const { IngestService } = require('./ingest.service');
const { IngestController } = require('./ingest.controller');

@Module({ providers: [IngestService], controllers: [IngestController] })
class IngestModule {}

module.exports = { IngestModule };
