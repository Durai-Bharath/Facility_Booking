const path = require('path');
const dotenv = require('dotenv');
const { z } = require('zod');

const DEFAULT_DEV_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

class ConfigError extends Error {
  constructor(issues) {
    super(`Invalid configuration:\n${issues.map((i) => `  - ${i}`).join('\n')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

// Treat empty strings (e.g. `FOO=` in .env) as "not set".
const optionalString = z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().optional());
const optionalInt = (fallback) =>
  z.preprocess((v) => (v === '' || v === undefined ? fallback : v), z.coerce.number().int().min(0));

const envSchema = z.object({
  NODE_ENV: z.preprocess(
    (v) => (v === '' || v === undefined ? 'development' : v),
    z.enum(['development', 'test', 'production']),
  ),
  PORT: optionalInt(8080),
  HOST: optionalString,
  MONGODB_URI: optionalString,
  MONGODB_DEV_URI: optionalString,
  MONGODB_PROD_URI: optionalString,
  JWT_SECRET: optionalString,
  JWT_EXPIRES_IN: optionalString,
  CORS_ORIGINS: optionalString,
  TRUST_PROXY: optionalString,
  LOG_LEVEL: optionalString,
  LOGIN_RATE_LIMIT_MAX: optionalInt(10),
  LOGIN_RATE_LIMIT_WINDOW_MINUTES: optionalInt(15),
  MAIL_USER: optionalString,
  MAIL_PASS: optionalString,
  ADMIN_USERID: optionalString,
  ADMIN_PASSWORD: optionalString,
  ADMIN_EMAIL: optionalString,
  ADMIN_NAME: optionalString,
});

/**
 * Pick the MongoDB connection string for the environment.
 * MONGODB_URI always wins. The legacy per-environment variables are honoured,
 * but development and test can never fall back to the production database.
 */
function resolveMongoUri(env) {
  if (env.MONGODB_URI) return env.MONGODB_URI;
  if (env.NODE_ENV === 'production') return env.MONGODB_PROD_URI;
  if (env.NODE_ENV === 'development') return env.MONGODB_DEV_URI;
  return undefined;
}

function parseTrustProxy(value, nodeEnv) {
  if (value === undefined) return nodeEnv === 'production' ? 1 : false;
  if (value === 'true') return true;
  if (value === 'false') return false;
  const asNumber = Number(value);
  return Number.isInteger(asNumber) ? asNumber : value;
}

function parseOrigins(value, nodeEnv) {
  if (value) {
    return value
      .split(',')
      .map((o) => o.trim().replace(/\/$/, ''))
      .filter(Boolean);
  }
  return nodeEnv === 'production' ? [] : DEFAULT_DEV_ORIGINS;
}

/** Build and validate the application configuration from an env object. Pure: no I/O. */
function buildConfig(rawEnv) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    throw new ConfigError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  }
  const env = parsed.data;
  const issues = [];

  const mongoUri = resolveMongoUri(env);
  if (!mongoUri) {
    issues.push(
      env.NODE_ENV === 'production'
        ? 'MONGODB_URI (or legacy MONGODB_PROD_URI) is required in production'
        : `MONGODB_URI (or legacy MONGODB_DEV_URI) is required in ${env.NODE_ENV}; the production database is never used outside production`,
    );
  } else if (env.NODE_ENV !== 'production' && env.MONGODB_PROD_URI && mongoUri === env.MONGODB_PROD_URI) {
    issues.push(`Refusing to use the production database (MONGODB_PROD_URI) while NODE_ENV=${env.NODE_ENV}`);
  }

  if (!env.JWT_SECRET) issues.push('JWT_SECRET is required');
  else if (env.JWT_SECRET.length < 32) issues.push('JWT_SECRET must be at least 32 characters');

  const corsOrigins = parseOrigins(env.CORS_ORIGINS, env.NODE_ENV);
  if (env.NODE_ENV === 'production' && corsOrigins.length === 0) {
    issues.push('CORS_ORIGINS is required in production (comma-separated list of allowed frontend origins)');
  }

  const adminFields = [env.ADMIN_USERID, env.ADMIN_PASSWORD, env.ADMIN_EMAIL];
  if (adminFields.some(Boolean) && !adminFields.every(Boolean)) {
    issues.push('ADMIN_USERID, ADMIN_PASSWORD and ADMIN_EMAIL must be set together (or all left empty)');
  }

  if (issues.length) throw new ConfigError(issues);

  return Object.freeze({
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    isTest: env.NODE_ENV === 'test',
    port: env.PORT,
    host: env.HOST, // undefined: every network interface
    mongoUri,
    jwt: Object.freeze({ secret: env.JWT_SECRET, expiresIn: env.JWT_EXPIRES_IN || '24h' }),
    corsOrigins: Object.freeze(corsOrigins),
    trustProxy: parseTrustProxy(env.TRUST_PROXY, env.NODE_ENV),
    logLevel: env.LOG_LEVEL || (env.NODE_ENV === 'test' ? 'silent' : 'info'),
    loginRateLimit: Object.freeze({
      max: env.LOGIN_RATE_LIMIT_MAX,
      windowMs: env.LOGIN_RATE_LIMIT_WINDOW_MINUTES * 60 * 1000,
    }),
    mail: Object.freeze({
      enabled: Boolean(env.MAIL_USER && env.MAIL_PASS),
      user: env.MAIL_USER,
      pass: env.MAIL_PASS,
    }),
    initialAdmin: env.ADMIN_USERID
      ? Object.freeze({ userId: env.ADMIN_USERID, password: env.ADMIN_PASSWORD, email: env.ADMIN_EMAIL, name: env.ADMIN_NAME || 'Administrator' })
      : null,
  });
}

/** Load backend/.env (except under test, which must never read real credentials) and build the config. */
function loadConfig() {
  if (process.env.NODE_ENV !== 'test') {
    dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  }
  return buildConfig(process.env);
}

module.exports = { buildConfig, loadConfig, ConfigError };
