const { DataSource, DefaultNamingStrategy } = require('typeorm');
const pg = require('pg');
const config = require('../config');
const { entities } = require('./entities');
const { Init1732500000000 } = require('./migrations/1732500000000-init');
const { WebsiteEnrichment1764100000000 } = require('./migrations/1764100000000-website-enrichment');
const { FixEnforce2faColumn1764100000001 } = require('./migrations/1764100000001-fix-enforce2fa-column');
const { DropRemovedFeatures1764100000002 } = require('./migrations/1764100000002-drop-removed-features');

// ids stay below 2^53, so bigint and numeric columns are returned as JS numbers
pg.types.setTypeParser(20, (v) => Number(v));
pg.types.setTypeParser(1700, (v) => Number(v));

const snake = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

class SnakeNamingStrategy extends DefaultNamingStrategy {
  columnName(propertyName, customName) {
    return customName || snake(propertyName);
  }
}

function resolveUrl() {
  return process.env.VIGIL_DATABASE_URL || config.databaseUrl;
}

function buildDataSource() {
  return new DataSource({
    type: 'postgres',
    url: resolveUrl(),
    entities,
    migrations: [Init1732500000000, WebsiteEnrichment1764100000000, FixEnforce2faColumn1764100000001, DropRemovedFeatures1764100000002],
    namingStrategy: new SnakeNamingStrategy(),
    synchronize: false,
    migrationsRun: false,
    extra: { max: config.hasRole('api') ? 20 : 10 },
  });
}

module.exports = { buildDataSource, resolveUrl, snake };
