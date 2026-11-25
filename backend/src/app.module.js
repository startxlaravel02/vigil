const { Module } = require('@nestjs/common');
const { DatabaseModule } = require('./database/database.module');
const { PlatformModule } = require('./platform/platform.module');
const { QueueModule } = require('./queue/queue.module');
const { EventsModule } = require('./events/events.module');
const { AuditModule } = require('./audit/audit.module');
const { BillingModule } = require('./billing/billing.module');
const { OrgsModule } = require('./organizations/orgs.module');
const { AuthModule } = require('./auth/auth.module');
const { UsersModule } = require('./users/users.module');
const { ProjectsModule } = require('./projects/projects.module');
const { ApiKeysModule } = require('./api-keys/api-keys.module');
const { HealthModule } = require('./health/health.module');
const { NotificationsModule } = require('./notifications/notifications.module');
const { AlarmsModule } = require('./alarms/alarms.module');
const { ResultsModule } = require('./results/results.module');
const { MonitorsModule } = require('./monitors/monitors.module');
const { IngestModule } = require('./ingest/ingest.module');
const { OverviewModule } = require('./overview/overview.module');
const { JobsModule } = require('./jobs/jobs.module');
const { StatusPagesModule } = require('./status-pages/status-pages.module');
const { WebhooksModule } = require('./webhooks/webhooks.module');
const { ReportsModule } = require('./reports/reports.module');
const { ProbesModule } = require('./probes/probes.module');
const { AdminModule } = require('./admin/admin.module');
const { MailModule } = require('./mail/mail.module');

const modules = [
  DatabaseModule, PlatformModule, QueueModule, EventsModule, AuditModule, BillingModule,
  OrgsModule, AuthModule, UsersModule, ProjectsModule, ApiKeysModule, HealthModule,
  NotificationsModule, AlarmsModule, ResultsModule, MonitorsModule,
  IngestModule, OverviewModule, JobsModule, StatusPagesModule,
  WebhooksModule, ReportsModule, ProbesModule, AdminModule, MailModule,
];

@Module({ imports: modules })
class AppModule {}

module.exports = { AppModule };
