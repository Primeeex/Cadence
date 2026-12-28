import test from 'node:test';
import assert from 'node:assert/strict';
import {
  assertSafeExternalUrl,
  classifyInput,
  isPrivateOrReservedIp,
} from '../src/utils/url.js';

test('classifyInput detects YouTube, YouTube Music, Spotify, SoundCloud, direct audio, and search', () => {
  assert.equal(classifyInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ').kind, 'youtube_video');
  assert.equal(classifyInput('https://youtu.be/dQw4w9WgXcQ').kind, 'youtube_video');
  assert.equal(
    classifyInput('https://www.youtube.com/playlist?list=PL1234567890abcdef').kind,
    'youtube_playlist',
  );
  assert.equal(classifyInput('https://music.youtube.com/watch?v=dQw4w9WgXcQ').kind, 'youtube_music');
  assert.equal(
    classifyInput('https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC').kind,
    'spotify_track',
  );
  assert.equal(
    classifyInput('https://open.spotify.com/intl-de/album/6akEvsycLGftJxYudPjmqK').kind,
    'spotify_album',
  );
  assert.equal(
    classifyInput('https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M').kind,
    'spotify_playlist',
  );
  assert.equal(
    classifyInput('spotify:track:4uLU6hMCjMI75M1A2tKUQC').kind,
    'spotify_track',
  );
  assert.equal(
    classifyInput('https://soundcloud.com/artist/track-name').kind,
    'soundcloud_track',
  );
  assert.equal(
    classifyInput('https://soundcloud.com/artist/sets/my-playlist').kind,
    'soundcloud_playlist',
  );
  assert.equal(
    classifyInput('https://cdn.example.com/audio/song.mp3').kind,
    'direct_audio',
  );
  assert.equal(classifyInput('never gonna give you up').kind, 'search');
  assert.equal(classifyInput('https://evil.example.com/page').kind, 'unsupported_url');
});

test('isPrivateOrReservedIp blocks loopback, RFC1918, metadata, and IPv4-mapped IPv6 addresses', () => {
  assert.equal(isPrivateOrReservedIp('127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('10.0.0.5'), true);
  assert.equal(isPrivateOrReservedIp('172.16.10.2'), true);
  assert.equal(isPrivateOrReservedIp('192.168.1.10'), true);
  assert.equal(isPrivateOrReservedIp('169.254.169.254'), true);
  assert.equal(isPrivateOrReservedIp('::1'), true);
  assert.equal(isPrivateOrReservedIp('::ffff:127.0.0.1'), true);
  assert.equal(isPrivateOrReservedIp('fe80::1'), true);
  assert.equal(isPrivateOrReservedIp('1.1.1.1'), false);
  assert.equal(isPrivateOrReservedIp('8.8.8.8'), false);
});

test('assertSafeExternalUrl blocks non-http schemes, localhost, credentials, and private IPs', async () => {
  await assert.rejects(() => assertSafeExternalUrl('file:///etc/passwd'));
  await assert.rejects(() => assertSafeExternalUrl('http://localhost/stream.mp3'));
  await assert.rejects(() => assertSafeExternalUrl('http://127.0.0.1:8080/a.mp3'));
  await assert.rejects(() => assertSafeExternalUrl('http://169.254.169.254/latest/meta-data'));
  await assert.rejects(() => assertSafeExternalUrl('https://user:pass@example.com/a.mp3'));
  const ok = await assertSafeExternalUrl('https://1.1.1.1/audio.mp3');
  assert.equal(ok.hostname, '1.1.1.1');
});
