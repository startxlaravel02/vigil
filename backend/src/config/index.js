const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const bool = (def) => z.enum(['true', 'false']).default(def).transform((v) => v === 'true');
const text = z.string().default('');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().default(4000),
  RUN_ROLES: z.string().default('api,scheduler,worker,notifier,mail'),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: text,
  EMBEDDED_PG_PORT: z.coerce.number().default(54329),
  APP_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:4000'),
  CORS_ORIGINS: z.string().default('http://localhost:5173'),
  JWT_SECRET: z.string().min(16),
  JWT_ACCESS_TTL_SEC: z.coerce.number().default(900),
  REFRESH_TTL_DAYS: z.coerce.number().default(30),
  ENCRYPTION_KEYS: z.string().min(3),
  ENCRYPTION_ACTIVE_KEY: z.string().default('1'),
  PUBLIC_REGISTRATION: bool('true'),
  EMAIL_VERIFICATION_REQUIRED: bool('false'),
  SUPERADMIN_EMAIL: z.string().default('admin@vigil.local'),
  SUPERADMIN_PASSWORD: z.string().default('Admin@12345'),
  SEED_DEMO: bool('true'),
  SMTP_HOST: text,
  SMTP_PORT: z.coerce.number().default(587),
  SMTP_SECURE: bool('false'),
  SMTP_USER: text,
  SMTP_PASS: text,
  SMTP_FROM: z.string().default('Vigil <no-reply@vigil.local>'),
  MAIL_STORAGE_PATH: z.string().default('./storage/mail'),
  GOOGLE_CLIENT_ID: text,
  GOOGLE_CLIENT_SECRET: text,
  MS_CLIENT_ID: text,
  MS_CLIENT_SECRET: text,
  MS_TENANT: z.string().default('common'),
  BILLING_PROVIDER: z.enum(['manual', 'stripe']).default('manual'),
  STRIPE_SECRET_KEY: text,
  STRIPE_WEBHOOK_SECRET: text,
  STRIPE_PRICE_STARTER: text,
  STRIPE_PRICE_PRO: text,
  STRIPE_PRICE_BUSINESS: text,
  DEAD_MAN_SWITCH_URL: text,
  ALLOW_PRIVATE_TARGETS: bool('false'),
  GOOGLE_SAFE_BROWSING_API_KEY: text,
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`);
  throw new Error(`Invalid environment configuration:\n${lines.join('\n')}`);
}

const env = parsed.data;
const keys = Object.fromEntries(
  env.ENCRYPTION_KEYS.split(',').map((pair) => {
    const [id, b64] = pair.trim().split(':');
    const key = Buffer.from(b64, 'base64');
    if (key.length !== 32) throw new Error(`Encryption key ${id} must be 32 bytes (base64)`);
    return [id, key];
  }),
);
if (!keys[env.ENCRYPTION_ACTIVE_KEY]) throw new Error('ENCRYPTION_ACTIVE_KEY not found in ENCRYPTION_KEYS');

const ROLES = ['api', 'scheduler', 'worker', 'notifier', 'mail'];
const roles = env.RUN_ROLES.split(',').map((r) => r.trim()).filter(Boolean);
for (const r of roles) if (!ROLES.includes(r)) throw new Error(`Unknown role in RUN_ROLES: ${r}`);

const abs = (p) => path.resolve(path.join(__dirname, '..', '..'), p);

module.exports = {
  env: env.NODE_ENV,
  isProd: env.NODE_ENV === 'production',
  isTest: env.NODE_ENV === 'test',
  port: env.PORT,
  roles,
  hasRole: (r) => roles.includes(r),
  logLevel: env.LOG_LEVEL,
  databaseUrl: env.DATABASE_URL,
  embeddedPgPort: env.EMBEDDED_PG_PORT,
  appUrl: env.APP_URL.replace(/\/$/, ''),
  apiUrl: env.API_URL.replace(/\/$/, ''),
  corsOrigins: env.CORS_ORIGINS.split(',').map((s) => s.trim()).filter(Boolean),
  jwt: { secret: env.JWT_SECRET, accessTtlSec: env.JWT_ACCESS_TTL_SEC, refreshTtlDays: env.REFRESH_TTL_DAYS },
  crypto: { keys, activeKeyId: env.ENCRYPTION_ACTIVE_KEY },
  publicRegistration: env.PUBLIC_REGISTRATION,
  emailVerificationRequired: env.EMAIL_VERIFICATION_REQUIRED,
  superadmin: { email: env.SUPERADMIN_EMAIL, password: env.SUPERADMIN_PASSWORD },
  seedDemo: env.SEED_DEMO,
  smtp: {
    host: env.SMTP_HOST, port: env.SMTP_PORT, secure: env.SMTP_SECURE,
    user: env.SMTP_USER, pass: env.SMTP_PASS, from: env.SMTP_FROM,
  },
  mailStoragePath: abs(env.MAIL_STORAGE_PATH),
  oauth: {
    google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
    microsoft: { clientId: env.MS_CLIENT_ID, clientSecret: env.MS_CLIENT_SECRET, tenant: env.MS_TENANT },
  },
  billing: {
    provider: env.BILLING_PROVIDER,
    stripeSecret: env.STRIPE_SECRET_KEY,
    stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
    prices: { starter: env.STRIPE_PRICE_STARTER, pro: env.STRIPE_PRICE_PRO, business: env.STRIPE_PRICE_BUSINESS },
  },
  deadManSwitchUrl: env.DEAD_MAN_SWITCH_URL,
  allowPrivateTargets: env.ALLOW_PRIVATE_TARGETS,
  safeBrowsingApiKey: env.GOOGLE_SAFE_BROWSING_API_KEY,
  rootDir: abs('.'),
};
