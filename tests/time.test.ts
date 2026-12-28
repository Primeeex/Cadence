import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProgressBar,
  calcTotalDuration,
  formatDuration,
  formatUptime,
  parseTimestamp,
} from '../src/utils/time.js';

test('formatDuration handles seconds, minutes, hours, and live streams', () => {
  assert.equal(formatDuration(0, false), '0:00');
  assert.equal(formatDuration(0, true), 'LIVE');
  assert.equal(formatDuration(65_000), '1:05');
  assert.equal(formatDuration(3_723_000), '1:02:03');
});

test('parseTimestamp parses numeric, colon, and unit strings and rejects invalid inputs', () => {
  assert.equal(parseTimestamp('90'), 90_000);
  assert.equal(parseTimestamp('1:30'), 90_000);
  assert.equal(parseTimestamp('01:02:03'), 3_723_000);
  assert.equal(parseTimestamp('1h 2m 3s'), 3_723_000);
  assert.equal(parseTimestamp('2m15s'), 135_000);
  assert.equal(parseTimestamp('1:75'), null);
  assert.equal(parseTimestamp('-10'), null);
  assert.equal(parseTimestamp('abc'), null);
});

test('buildProgressBar handles normal progress and live mode', () => {
  const bar = buildProgressBar(50_000, 100_000, 11);
  assert.ok(bar.includes('🔘'));
  assert.equal(buildProgressBar(0, 0, 10, true).endsWith('🔴'), true);
});

test('calcTotalDuration flags unknown and live tracks', () => {
  const result = calcTotalDuration([
    { durationMs: 60_000, isLive: false },
    { durationMs: 0, isLive: true },
    { durationMs: 120_000, isLive: false },
  ]);
  assert.equal(result.totalMs, 180_000);
  assert.equal(result.hasUnknown, true);
});

test('formatUptime formats multi-unit durations', () => {
  assert.equal(formatUptime(5_000), '5s');
  assert.equal(formatUptime(90_000), '1m 30s');
  assert.equal(formatUptime(86_400_000 + 3_600_000), '1d 1h');
});
