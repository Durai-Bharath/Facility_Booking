import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { buildConfig, ConfigError } = require('../../src/config');

const SECRET = 'x'.repeat(32);
const PROD_URI = 'mongodb+srv://prod.example.net/app';
const DEV_URI = 'mongodb+srv://dev.example.net/app';

function errorOf(fn) {
  try {
    fn();
  } catch (err) {
    return err;
  }
  throw new Error('expected buildConfig to throw');
}

describe('buildConfig', () => {
  it('defaults to development and uses MONGODB_DEV_URI, never the production URI', () => {
    const config = buildConfig({ JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI, MONGODB_PROD_URI: PROD_URI });
    expect(config.env).toBe('development');
    expect(config.mongoUri).toBe(DEV_URI);
  });

  it('fails in development when only the production URI is configured', () => {
    const err = errorOf(() => buildConfig({ JWT_SECRET: SECRET, MONGODB_PROD_URI: PROD_URI }));
    expect(err).toBeInstanceOf(ConfigError);
    expect(err.message).toMatch(/production database is never used outside production/);
  });

  it('refuses MONGODB_URI pointing at the production database outside production', () => {
    const err = errorOf(() =>
      buildConfig({ NODE_ENV: 'development', JWT_SECRET: SECRET, MONGODB_URI: PROD_URI, MONGODB_PROD_URI: PROD_URI }),
    );
    expect(err.message).toMatch(/Refusing to use the production database/);
  });

  it('test environment ignores the legacy URIs entirely', () => {
    const err = errorOf(() =>
      buildConfig({ NODE_ENV: 'test', JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI, MONGODB_PROD_URI: PROD_URI }),
    );
    expect(err.message).toMatch(/MONGODB_URI/);
  });

  it('uses the legacy MONGODB_PROD_URI in production and requires CORS_ORIGINS', () => {
    const err = errorOf(() =>
      buildConfig({ NODE_ENV: 'production', JWT_SECRET: SECRET, MONGODB_PROD_URI: PROD_URI }),
    );
    expect(err.message).toMatch(/CORS_ORIGINS is required in production/);

    const config = buildConfig({
      NODE_ENV: 'production',
      JWT_SECRET: SECRET,
      MONGODB_PROD_URI: PROD_URI,
      CORS_ORIGINS: 'https://app.example.org/, https://admin.example.org',
    });
    expect(config.mongoUri).toBe(PROD_URI);
    expect(config.corsOrigins).toEqual(['https://app.example.org', 'https://admin.example.org']);
    expect(config.trustProxy).toBe(1);
  });

  it('requires a JWT secret of at least 32 characters', () => {
    expect(errorOf(() => buildConfig({ MONGODB_DEV_URI: DEV_URI })).message).toMatch(/JWT_SECRET is required/);
    expect(errorOf(() => buildConfig({ MONGODB_DEV_URI: DEV_URI, JWT_SECRET: 'short' })).message).toMatch(
      /at least 32 characters/,
    );
  });

  it('treats empty strings as unset and reports every problem at once', () => {
    const err = errorOf(() => buildConfig({ NODE_ENV: 'production', JWT_SECRET: '', MONGODB_URI: '' }));
    expect(err.issues.length).toBeGreaterThanOrEqual(3);
  });

  it('requires the initial admin fields together', () => {
    const base = { JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI };
    expect(errorOf(() => buildConfig({ ...base, ADMIN_USERID: 'admin' })).message).toMatch(/must be set together/);
    expect(buildConfig(base).initialAdmin).toBeNull();
    expect(
      buildConfig({ ...base, ADMIN_USERID: 'admin', ADMIN_PASSWORD: 'p', ADMIN_EMAIL: 'a@b.c' }).initialAdmin,
    ).toEqual({ userId: 'admin', password: 'p', email: 'a@b.c', name: 'Administrator' });
  });

  it('enables mail only when both credentials are present', () => {
    const base = { JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI };
    expect(buildConfig({ ...base, MAIL_USER: 'a@b.c' }).mail.enabled).toBe(false);
    expect(buildConfig({ ...base, MAIL_USER: 'a@b.c', MAIL_PASS: 'p' }).mail.enabled).toBe(true);
  });

  it('defaults CORS to the local Vite dev server outside production', () => {
    const config = buildConfig({ JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI });
    expect(config.corsOrigins).toContain('http://localhost:5173');
    expect(config.trustProxy).toBe(false);
  });

  it('listens on every interface unless HOST is set', () => {
    const base = { JWT_SECRET: SECRET, MONGODB_DEV_URI: DEV_URI };
    expect(buildConfig({ ...base, HOST: '' }).host).toBeUndefined();
    expect(buildConfig({ ...base, HOST: '127.0.0.1' }).host).toBe('127.0.0.1');
  });

  it('rejects an invalid NODE_ENV', () => {
    expect(errorOf(() => buildConfig({ NODE_ENV: 'staging', JWT_SECRET: SECRET })).message).toMatch(/NODE_ENV/);
  });
});
