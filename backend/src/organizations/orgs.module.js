const { Module } = require('@nestjs/common');
const { OrgsService } = require('./orgs.service');
const { MembersService } = require('./members.service');
const { ExportService } = require('./export.service');
const { OrgsController } = require('./orgs.controller');

@Module({
  providers: [OrgsService, MembersService, ExportService],
  controllers: [OrgsController],
  exports: [OrgsService, MembersService],
})
class OrgsModule {}

module.exports = { OrgsModule };
