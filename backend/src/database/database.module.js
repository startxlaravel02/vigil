const { Module, Global } = require('@nestjs/common');
const { DatabaseService } = require('./database.service');

@Global()
@Module({ providers: [DatabaseService], exports: [DatabaseService] })
class DatabaseModule {}

module.exports = { DatabaseModule };
