import test from 'node:test';
import assert from 'node:assert/strict';
import { MusicQueue } from '../src/music/queue.js';
import type { RequesterInfo, Track } from '../src/types/music.js';

const requester: RequesterInfo = {
  id: '123456789',
  tag: 'tester#0001',
  displayName: 'Tester',
};

function makeTrack(n: number, durationMs = 180_000): Track {
  return {
    id: `track-${n}`,
    title: `Song ${n}`,
    artist: `Artist ${n}`,
    url: `https://www.youtube.com/watch?v=test00000${String(n).padStart(2, '0')}`,
    source: 'youtube',
    durationMs,
    isLive: false,
    requester,
  };
}

test('queue adds tracks, starts playback, and tracks upcoming size', () => {
  const q = new MusicQueue(10);
  q.add(makeTrack(1));
  q.add(makeTrack(2));
  assert.equal(q.size, 2);

  const current = q.startNext();
  assert.equal(current?.id, 'track-1');
  assert.equal(q.size, 1);

  q.add(makeTrack(3), true); // play next
  assert.equal(q.upcoming[0]?.id, 'track-3');
});

test('queue enforces max size cleanly in add and addMany', () => {
  const q = new MusicQueue(3);
  q.add(makeTrack(1));
  q.startNext();
  const res = q.addMany([makeTrack(2), makeTrack(3), makeTrack(4)]);
  assert.equal(res.added, 2);
  assert.equal(res.skipped, 1);
  assert.throws(() => q.add(makeTrack(5)));
});

test('shuffle randomizes upcoming queue without changing current track', () => {
  const q = new MusicQueue(50);
  const tracks = Array.from({ length: 10 }, (_, i) => makeTrack(i + 1));
  q.addMany(tracks);
  q.startNext();
  const beforeCurrent = q.current?.id;

  // Deterministic RNG
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };

  const count = q.shuffle(rng);
  assert.equal(count, 9);
  assert.equal(q.current?.id, beforeCurrent);
  assert.equal(q.shuffled, true);
  assert.equal(q.upcoming.length, 9);
  assert.deepEqual(
    new Set(q.upcoming.map((t) => t.id)),
    new Set(tracks.slice(1).map((t) => t.id)),
  );
});

test('remove, move, and clearUpcoming operate accurately', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1), makeTrack(2), makeTrack(3), makeTrack(4)]);
  q.startNext(); // current: 1, upcoming: [2, 3, 4]

  const moved = q.move(3, 1); // move 4 -> front: [4, 2, 3]
  assert.equal(moved.id, 'track-4');
  assert.deepEqual(
    q.upcoming.map((t) => t.id),
    ['track-4', 'track-2', 'track-3'],
  );

  const removed = q.remove(2); // remove 2: [4, 3]
  assert.equal(removed.id, 'track-2');
  assert.deepEqual(
    q.upcoming.map((t) => t.id),
    ['track-4', 'track-3'],
  );

  assert.throws(() => q.remove(99));
  assert.throws(() => q.move(1, 99));

  const cleared = q.clearUpcoming();
  assert.equal(cleared, 2);
  assert.equal(q.current?.id, 'track-1');
  assert.equal(q.size, 0);
});

test('loop mode: track replays on ended, advances on skipped or error', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1), makeTrack(2)]);
  q.startNext();
  q.setLoopMode('track');

  assert.equal(q.advance('ended')?.id, 'track-1');
  assert.equal(q.advance('ended')?.id, 'track-1');
  assert.equal(q.advance('skipped')?.id, 'track-2');
  // Error must NEVER infinitely spin on track-2
  assert.equal(q.advance('error'), null);
});

test('loop mode: queue rotates on ended/skipped and avoids infinite single-track error loop', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1), makeTrack(2)]);
  q.startNext();
  q.setLoopMode('queue');

  assert.equal(q.advance('ended')?.id, 'track-2');
  assert.equal(q.advance('ended')?.id, 'track-1');
  assert.equal(q.advance('skipped')?.id, 'track-2');

  // If only 1 track remains and it errors, queue must NOT spin on it
  q.clearUpcoming();
  assert.equal(q.advance('error'), null);
});

test('loop mode: count replays exactly N extra times then advances', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1), makeTrack(2)]);
  q.startNext();
  q.setLoopMode('count', 2);

  assert.equal(q.advance('ended')?.id, 'track-1'); // remaining 1
  assert.equal(q.loop.remainingCount, 1);
  assert.equal(q.advance('ended')?.id, 'track-1'); // remaining 0
  assert.equal(q.loop.remainingCount, 0);
  assert.equal(q.advance('ended')?.id, 'track-2'); // advances & resets remaining for next track
  assert.equal(q.loop.remainingCount, 2);
});

test('previous restores history and pushes current back to front', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1), makeTrack(2), makeTrack(3)]);
  q.startNext();
  q.advance('ended'); // current: 2, history: [1], upcoming: [3]

  const prev = q.previous();
  assert.equal(prev?.id, 'track-1');
  assert.equal(q.current?.id, 'track-1');
  assert.deepEqual(
    q.upcoming.map((t) => t.id),
    ['track-2', 'track-3'],
  );
});

test('serialize and hydrateTracks preserve essential metadata', () => {
  const q = new MusicQueue(20);
  q.addMany([makeTrack(1, 120_000), makeTrack(2, 240_000)]);
  q.startNext();
  const serialized = q.serialize();
  assert.equal(serialized.length, 2);

  const hydrated = MusicQueue.hydrateTracks(serialized, requester);
  assert.equal(hydrated.length, 2);
  assert.equal(hydrated[0]?.title, 'Song 1');
  assert.equal(hydrated[1]?.durationMs, 240_000);
  assert.notEqual(hydrated[0]?.id, hydrated[1]?.id);
});

test('cycleLoopMode cycles off -> track -> queue -> off', () => {
  const q = new MusicQueue(20);
  assert.equal(q.cycleLoopMode().mode, 'track');
  assert.equal(q.cycleLoopMode().mode, 'queue');
  assert.equal(q.cycleLoopMode().mode, 'off');
});
