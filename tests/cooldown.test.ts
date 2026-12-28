import test from 'node:test';
import assert from 'node:assert/strict';
import { CooldownManager } from '../src/utils/cooldown.js';

test('CooldownManager enforces TTL, isolates users/guilds, and prunes expired entries', () => {
  const cm = new CooldownManager();
  assert.equal(cm.consume('play', 'g1', 'u1', 2_000, 1_000), 0);
  assert.equal(cm.consume('play', 'g1', 'u1', 2_000, 1_500), 1_500);
  assert.equal(cm.consume('play', 'g1', 'u2', 2_000, 1_500), 0);
  assert.equal(cm.consume('play', 'g2', 'u1', 2_000, 1_500), 0);
  assert.equal(cm.consume('play', 'g1', 'u1', 2_000, 3_000), 0);

  assert.equal(cm.size, 3);
  const pruned = cm.prune(4_000);
  assert.equal(pruned, 2);
  assert.equal(cm.size, 1);
});
