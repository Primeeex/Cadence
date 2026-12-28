import test from 'node:test';
import assert from 'node:assert/strict';
import { makeButtonId, makeSelectId, parseCustomId } from '../src/interactions/customIds.js';
import { BotError, classifyProviderError, ErrorCode, formatUserError } from '../src/utils/errors.js';

test('customIds encode and decode buttons and select menus cleanly', () => {
  const btn = makeButtonId('qpage', '3');
  assert.deepEqual(parseCustomId(btn), { kind: 'btn', action: 'qpage', arg: '3' });

  const sel = makeSelectId('search', 'abc123');
  assert.deepEqual(parseCustomId(sel), { kind: 'sel', action: 'search', arg: 'abc123' });

  assert.equal(parseCustomId('unrelated:btn:skip'), null);
});

test('classifyProviderError maps raw stderr into safe BotErrors', () => {
  assert.equal(classifyProviderError('Video unavailable in your country', 'YouTube').code, ErrorCode.TRACK_UNAVAILABLE);
  assert.equal(classifyProviderError('HTTP Error 429: Too Many Requests', 'YouTube').code, ErrorCode.RATE_LIMITED);
  assert.equal(classifyProviderError('Private video. Sign in if you have been granted access', 'YouTube').code, ErrorCode.PRIVATE_PLAYLIST);
  assert.equal(formatUserError(new Error('internal stack secret')), 'Something went wrong while handling your request. Please try again in a moment.');
  assert.equal(formatUserError(new BotError(ErrorCode.QUEUE_FULL, 'Queue is full.')), 'Queue is full.');
});
