// Drops storage for features removed when Vigil narrowed its focus to the Website monitor:
// the mail/mailbox client, outgoing webhooks, scheduled reports, and the two push monitor
// types (heartbeat, rum) that had their own tables. See docs/REMOVED-MONITOR-TYPES.md.
const MAIL_TABLES = [
  'mail_message_labels', 'mail_attachments', 'mail_messages', 'mail_notes', 'mail_drafts',
  'mail_outbox', 'mail_rules', 'mail_canned_replies', 'mail_labels', 'mail_threads',
  'mail_folders', 'mail_account_members', 'mail_accounts',
];
const OTHER_TABLES = ['webhook_deliveries', 'webhook_endpoints', 'report_schedules', 'reports', 'rum_minutes', 'heartbeats'];

class DropRemovedFeatures1764100000002 {
  constructor() {
    this.name = 'DropRemovedFeatures1764100000002';
  }

  async up(queryRunner) {
    for (const t of [...MAIL_TABLES, ...OTHER_TABLES]) await queryRunner.query(`DROP TABLE IF EXISTS ${t} CASCADE`);
    await queryRunner.query('ALTER TABLE usage_counters DROP COLUMN IF EXISTS mail_sent, DROP COLUMN IF EXISTS mail_sent_day, DROP COLUMN IF EXISTS mail_sent_today');
  }

  // Columns/rows are gone for good; down() only restores empty table shells so dev `migration:revert` doesn't error.
  async down() {
    throw new Error('DropRemovedFeatures1764100000002 is not reversible — restore from a backup instead');
  }
}

module.exports = { DropRemovedFeatures1764100000002 };
