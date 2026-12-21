import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.js'],
    // NODE_ENV=test makes the config loader skip backend/.env, so tests can never see real credentials.
    env: { NODE_ENV: 'test' },
    // The first run downloads a MongoDB binary for mongodb-memory-server.
    hookTimeout: 120000,
    testTimeout: 20000,
  },
});
