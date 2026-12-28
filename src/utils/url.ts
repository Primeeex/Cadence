import dns from 'node:dns/promises';
import net from 'node:net';
import { ALLOWED_DIRECT_EXTENSIONS } from '../config/constants.js';
import { BotError, ErrorCode } from './errors.js';

export type InputClassification =
  | { kind: 'youtube_video'; url: string; id: string }
  | { kind: 'youtube_music'; url: string; id?: string; playlistId?: string }
  | { kind: 'youtube_playlist'; url: string; playlistId: string }
  | { kind: 'spotify_track'; url: string; id: string }
  | { kind: 'spotify_album'; url: string; id: string }
  | { kind: 'spotify_playlist'; url: string; id: string }
  | { kind: 'spotify_artist'; url: string; id: string }
  | { kind: 'soundcloud_track'; url: string }
  | { kind: 'soundcloud_playlist'; url: string }
  | { kind: 'direct_audio'; url: string }
  | { kind: 'unsupported_url'; url: string }
  | { kind: 'search'; query: string };

const YOUTUBE_VIDEO_ID_RE = /^[a-zA-Z0-9_-]{11}$/;
const SPOTIFY_ID_RE = /^[a-zA-Z0-9]{22}$/;

/**
 * Checks whether a string looks like an HTTP(S) URL.
 */
export function parseHttpUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isDirectAudioUrl(urlString: string): boolean {
  const parsed = parseHttpUrl(urlString);
  if (!parsed) return false;
  const pathname = parsed.pathname.toLowerCase();
  return ALLOWED_DIRECT_EXTENSIONS.some((ext) => pathname.endsWith(ext));
}

export function parseSpotifyUrl(url: URL): InputClassification | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'open.spotify.com' && host !== 'play.spotify.com') return null;

  // Strip optional locale segment e.g. /intl-de/track/...
  const segments = url.pathname
    .split('/')
    .filter(Boolean)
    .filter((seg, idx) => !(idx === 0 && /^intl-[a-z]{2}(?:-[a-z]{2})?$/i.test(seg)));

  const [type, id] = segments;
  if (!type || !id || !SPOTIFY_ID_RE.test(id)) return null;

  const cleanUrl = `https://open.spotify.com/${type}/${id}`;
  switch (type) {
    case 'track':
      return { kind: 'spotify_track', url: cleanUrl, id };
    case 'album':
      return { kind: 'spotify_album', url: cleanUrl, id };
    case 'playlist':
      return { kind: 'spotify_playlist', url: cleanUrl, id };
    case 'artist':
      return { kind: 'spotify_artist', url: cleanUrl, id };
    default:
      return null;
  }
}

export function parseYouTubeUrl(url: URL): InputClassification | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  const isYtMusic = host === 'music.youtube.com';
  const isYt = host === 'youtube.com' || host === 'youtube-nocookie.com';
  const isShort = host === 'youtu.be';

  if (!isYtMusic && !isYt && !isShort) return null;

  if (isShort) {
    const id = url.pathname.slice(1).split('/')[0];
    if (id && YOUTUBE_VIDEO_ID_RE.test(id)) {
      return { kind: 'youtube_video', url: `https://www.youtube.com/watch?v=${id}`, id };
    }
    return null;
  }

  const playlistId = url.searchParams.get('list') ?? undefined;
  const videoId = url.searchParams.get('v') ?? undefined;

  if (isYtMusic) {
    if (playlistId && !videoId) {
      return {
        kind: 'youtube_music',
        url: `https://music.youtube.com/playlist?list=${playlistId}`,
        playlistId,
      };
    }
    if (videoId && YOUTUBE_VIDEO_ID_RE.test(videoId)) {
      return {
        kind: 'youtube_music',
        url: `https://music.youtube.com/watch?v=${videoId}`,
        id: videoId,
        playlistId,
      };
    }
    if (playlistId) {
      return {
        kind: 'youtube_music',
        url: `https://music.youtube.com/playlist?list=${playlistId}`,
        playlistId,
      };
    }
    return null;
  }

  if (url.pathname.startsWith('/playlist') && playlistId) {
    return {
      kind: 'youtube_playlist',
      url: `https://www.youtube.com/playlist?list=${playlistId}`,
      playlistId,
    };
  }

  if (url.pathname.startsWith('/shorts/')) {
    const id = url.pathname.split('/')[2];
    if (id && YOUTUBE_VIDEO_ID_RE.test(id)) {
      return { kind: 'youtube_video', url: `https://www.youtube.com/watch?v=${id}`, id };
    }
  }

  if (videoId && YOUTUBE_VIDEO_ID_RE.test(videoId)) {
    return {
      kind: 'youtube_video',
      url: `https://www.youtube.com/watch?v=${videoId}`,
      id: videoId,
    };
  }

  if (playlistId) {
    return {
      kind: 'youtube_playlist',
      url: `https://www.youtube.com/playlist?list=${playlistId}`,
      playlistId,
    };
  }

  return null;
}

export function parseSoundCloudUrl(url: URL): InputClassification | null {
  const host = url.hostname.toLowerCase().replace(/^www\./, '').replace(/^m\./, '');
  if (host === 'on.soundcloud.com') {
    return { kind: 'soundcloud_track', url: url.toString() };
  }
  if (host !== 'soundcloud.com') return null;

  const segments = url.pathname.split('/').filter(Boolean);
  if (segments.length < 2) return null;

  // soundcloud.com/<user>/sets/<playlist>
  if (segments[1] === 'sets' && segments.length >= 3) {
    return { kind: 'soundcloud_playlist', url: url.toString() };
  }
  if (segments[0] === 'discover') {
    return { kind: 'soundcloud_playlist', url: url.toString() };
  }
  return { kind: 'soundcloud_track', url: url.toString() };
}

/**
 * Classifies a user query or URL into the proper music source handler.
 */
export function classifyInput(rawInput: string): InputClassification {
  const input = rawInput.trim();

  // Handle spotify: URI format (e.g. spotify:track:...)
  const spotifyUriMatch = /^spotify:(track|album|playlist|artist):([a-zA-Z0-9]{22})$/.exec(input);
  if (spotifyUriMatch) {
    const [, type, id] = spotifyUriMatch as unknown as [string, 'track' | 'album' | 'playlist' | 'artist', string];
    const cleanUrl = `https://open.spotify.com/${type}/${id}`;
    return { kind: `spotify_${type}`, url: cleanUrl, id } as InputClassification;
  }

  const url = parseHttpUrl(input);
  if (!url) {
    return { kind: 'search', query: input };
  }

  const spotify = parseSpotifyUrl(url);
  if (spotify) return spotify;

  const youtube = parseYouTubeUrl(url);
  if (youtube) return youtube;

  const soundcloud = parseSoundCloudUrl(url);
  if (soundcloud) return soundcloud;

  if (isDirectAudioUrl(url.toString())) {
    return { kind: 'direct_audio', url: url.toString() };
  }

  return { kind: 'unsupported_url', url: url.toString() };
}

/**
 * Returns true if the given IPv4/IPv6 address belongs to loopback, private,
 * link-local, multicast, or cloud-metadata ranges.
 */
export function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses like ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const v4Part = normalized.slice(7);
    if (net.isIPv4(v4Part)) return isPrivateOrReservedIp(v4Part);
  }

  if (net.isIPv4(normalized)) {
    const parts = normalized.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
    const [a, b] = parts as [number, number, number, number];

    if (a === 0) return true; // 0.0.0.0/8
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
    if (a === 127) return true; // Loopback 127.0.0.0/8
    if (a === 169 && b === 254) return true; // Link-local & cloud metadata 169.254.0.0/16
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a >= 224) return true; // Multicast & reserved
    return false;
  }

  if (net.isIPv6(normalized)) {
    if (normalized === '::' || normalized === '::1') return true;
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) return true; // ULA fc00::/7
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // Link-local fe80::/10
    }
    if (normalized.startsWith('ff')) return true; // Multicast
    return false;
  }

  return true;
}

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'metadata.google.internal',
  'metadata.internal',
  'ip6-localhost',
  'ip6-loopback',
]);

/**
 * Validates an external URL against SSRF rules (scheme allowlist + hostname check +
 * DNS resolution check against private/loopback/metadata IP ranges).
 */
export async function assertSafeExternalUrl(rawUrl: string): Promise<URL> {
  const parsed = parseHttpUrl(rawUrl);
  if (!parsed) {
    throw new BotError(ErrorCode.INVALID_URL, 'Only valid http:// and https:// URLs are allowed.');
  }

  if (parsed.username || parsed.password) {
    throw new BotError(ErrorCode.INVALID_URL, 'URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.localhost') || hostname.endsWith('.local')) {
    throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'That URL host is not permitted.');
  }

  if (net.isIP(hostname) !== 0) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'Private or local network URLs are not permitted.');
    }
    return parsed;
  }

  let records: { address: string }[];
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw new BotError(ErrorCode.NETWORK_ERROR, `Could not resolve hostname \`${hostname}\`.`);
  }

  if (records.length === 0) {
    throw new BotError(ErrorCode.NETWORK_ERROR, `Could not resolve hostname \`${hostname}\`.`);
  }

  for (const record of records) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'Private or local network URLs are not permitted.');
    }
  }

  return parsed;
}
