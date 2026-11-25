class WebsiteEnrichment1764100000000 {
  constructor() {
    this.name = 'WebsiteEnrichment1764100000000';
  }

  async up(queryRunner) {
    await queryRunner.query("ALTER TABLE monitor_state ADD COLUMN IF NOT EXISTS enrichment JSONB NOT NULL DEFAULT '{}'::jsonb");
  }

  async down(queryRunner) {
    await queryRunner.query('ALTER TABLE monitor_state DROP COLUMN IF EXISTS enrichment');
  }
}

module.exports = { WebsiteEnrichment1764100000000 };
