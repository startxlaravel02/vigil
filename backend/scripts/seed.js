process.env.RUN_ROLES = 'api';
require('../src/register');
const { NestFactory } = require('@nestjs/core');
const config = require('../src/config');
const { seedPlatform } = require('../src/seed/platform');
const { seedDemo } = require('../src/seed/demo');

async function main() {
  const { AppModule } = require('../src/app.module');
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    await seedPlatform(app);
    if (config.seedDemo) await seedDemo(app);
  } finally {
    await app.close();
  }
}

main().catch((err) => { console.error(err); process.exit(1); });
