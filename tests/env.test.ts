import test from 'node:test';
import assert from 'node:assert/strict';
import { loadEnv } from '../src/config/env.js';

test('loadEnv validates required Discord and PostgreSQL fields and applies defaults', () => {
  const env = loadEnv({
    DISCORD_TOKEN: 'dummy-token',
    DISCORD_CLIENT_ID: '123456789012345678',
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/cadence',
  });
  assert.equal(env.DEFAULT_VOLUME, 75);
  assert.equal(env.DEFAULT_MAX_QUEUE_SIZE, 500);
  assert.equal(env.ALLOW_DIRECT_AUDIO_URLS, true);
  assert.equal(env.SPOTIFY_CLIENT_ID, undefined);
});

test('loadEnv rejects non-Postgres DATABASE_URL', () => {
  assert.throws(() =>
    loadEnv({
      DISCORD_TOKEN: 'dummy',
      DISCORD_CLIENT_ID: '123',
      DATABASE_URL: 'mysql://localhost/db',
    }),
  );
});
