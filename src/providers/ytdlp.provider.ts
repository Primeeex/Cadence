import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import type { SearchProvider, StreamProvider } from '../audio/interfaces.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import { LIMITS } from '../config/constants.js';
import type {
  AudioSource,
  RequesterInfo,
  ResolveResult,
  StreamInfo,
  Track,
} from '../types/music.js';
import { BotError, classifyProviderError, ErrorCode } from '../utils/errors.js';
import { assertSafeExternalUrl } from '../utils/url.js';

interface YtDlpJsonEntry {
  id?: string;
  title?: string;
  uploader?: string;
  channel?: string;
  artist?: string;
  creator?: string;
  duration?: number;
  webpage_url?: string;
  url?: string;
  original_url?: string;
  thumbnail?: string;
  thumbnails?: Array<{ url?: string }>;
  is_live?: boolean;
  live_status?: string;
  album?: string;
  extractor_key?: string;
  extractor?: string;
  entries?: YtDlpJsonEntry[];
  playlist_title?: string;
  http_headers?: Record<string, string>;
}

const YTDLP_ALLOWED_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'soundcloud.com',
  'www.soundcloud.com',
  'm.soundcloud.com',
  'on.soundcloud.com',
];

function inferSourceFromUrl(url: string, fallback: AudioSource = 'youtube'): AudioSource {
  const lower = url.toLowerCase();
  if (lower.includes('music.youtube.com')) return 'youtube_music';
  if (lower.includes('youtube.com') || lower.includes('youtu.be')) return 'youtube';
  if (lower.includes('soundcloud.com')) return 'soundcloud';
  return fallback;
}

function isAllowedExtractorHost(urlString: string): boolean {
  try {
    const parsed = new URL(urlString);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return YTDLP_ALLOWED_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
  } catch {
    return false;
  }
}

export class YtDlpProvider implements SearchProvider, StreamProvider {
  public readonly id = 'yt-dlp';

  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
  ) {}

  private baseArgs(): string[] {
    const args = ['--no-warnings', '--no-call-home', '--no-progress'];
    if (this.env.YTDLP_COOKIES_FILE) {
      args.push('--cookies', this.env.YTDLP_COOKIES_FILE);
    }
    return args;
  }

  private run(args: string[], timeoutMs: number = LIMITS.STREAM_RESOLVE_TIMEOUT_MS): Promise<string> {
    return new Promise((resolve, reject) => {
      let stdout = '';
      let stderr = '';
      let finished = false;

      let child;
      try {
        child = spawn(this.env.YTDLP_PATH, args, {
          shell: false,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true,
        });
      } catch (err) {
        reject(classifyProviderError(err, 'yt-dlp'));
        return;
      }

      const timer = setTimeout(() => {
        if (!finished) {
          finished = true;
          try {
            child.kill('SIGKILL');
          } catch {
            // ignore
          }
          reject(new BotError(ErrorCode.NETWORK_ERROR, 'Timed out waiting for the audio provider.'));
        }
      }, timeoutMs);

      child.stdout.on('data', (chunk: Buffer) => {
        if (stdout.length < 15_000_000) {
          stdout += chunk.toString('utf8');
        }
      });

      child.stderr.on('data', (chunk: Buffer) => {
        if (stderr.length < 8000) {
          stderr += chunk.toString('utf8');
        }
      });

      child.on('error', (err) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        reject(classifyProviderError(err, 'yt-dlp'));
      });

      child.on('close', (code) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        if (code !== 0) {
          const detail = stderr.trim() || `yt-dlp exited with status ${code}`;
          this.logger.warn({ code, detail: detail.slice(0, 400) }, 'yt-dlp command failed');
          reject(classifyProviderError(detail, 'audio provider'));
          return;
        }
        resolve(stdout);
      });
    });
  }

  private mapEntryToTrack(entry: YtDlpJsonEntry, requester: RequesterInfo, fallbackSource: AudioSource): Track | null {
    const rawUrl =
      entry.webpage_url ??
      entry.original_url ??
      (entry.url && entry.url.startsWith('http')
        ? entry.url
        : entry.id && fallbackSource !== 'soundcloud'
          ? `https://www.youtube.com/watch?v=${entry.id}`
          : undefined);

    if (!rawUrl || !entry.title) return null;

    const artworkUrl =
      entry.thumbnail ??
      (Array.isArray(entry.thumbnails) && entry.thumbnails.length > 0
        ? entry.thumbnails[entry.thumbnails.length - 1]?.url
        : undefined);

    const isLive = Boolean(entry.is_live) || entry.live_status === 'is_live';
    const durationMs = !isLive && typeof entry.duration === 'number' && Number.isFinite(entry.duration)
      ? Math.max(0, Math.round(entry.duration * 1000))
      : 0;

    return {
      id: crypto.randomUUID(),
      title: entry.title.trim(),
      artist: (entry.artist ?? entry.creator ?? entry.uploader ?? entry.channel ?? 'Unknown Artist').trim(),
      url: rawUrl,
      source: inferSourceFromUrl(rawUrl, fallbackSource),
      durationMs,
      artworkUrl,
      isLive,
      album: entry.album,
      requester,
    };
  }

  public canResolveStream(track: Track): boolean {
    if (track.source === 'direct' || track.source === 'radio') return false;
    if (track.resolvedPlayableUrl && isAllowedExtractorHost(track.resolvedPlayableUrl)) return true;
    return isAllowedExtractorHost(track.url);
  }

  public async search(
    query: string,
    requester: RequesterInfo,
    limit: number,
    source?: AudioSource,
  ): Promise<Track[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) return [];

    const safeLimit = Math.max(1, Math.min(20, Math.floor(limit)));
    const targetSource = source ?? this.env.DEFAULT_SEARCH_SOURCE;
    const prefix =
      targetSource === 'soundcloud'
        ? `scsearch${safeLimit}:`
        : `ytsearch${safeLimit}:`;

    const args = [
      ...this.baseArgs(),
      '--dump-single-json',
      '--flat-playlist',
      '--skip-download',
      '--',
      `${prefix}${cleanQuery}`,
    ];

    const stdout = await this.run(args);
    const parsed = JSON.parse(stdout) as YtDlpJsonEntry;
    const entries = Array.isArray(parsed.entries) ? parsed.entries : [];

    const tracks: Track[] = [];
    for (const entry of entries) {
      const mapped = this.mapEntryToTrack(
        entry,
        requester,
        targetSource === 'soundcloud'
          ? 'soundcloud'
          : targetSource === 'youtube_music'
            ? 'youtube_music'
            : 'youtube',
      );
      if (mapped) tracks.push(mapped);
    }
    return tracks;
  }

  public async resolveUrl(url: string, requester: RequesterInfo, maxItems: number): Promise<ResolveResult> {
    if (!isAllowedExtractorHost(url)) {
      throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'That URL is not supported by the yt-dlp provider.');
    }

    const args = [
      ...this.baseArgs(),
      '--dump-single-json',
      '--flat-playlist',
      '--skip-download',
      '--playlist-end',
      String(Math.max(1, maxItems)),
      '--',
      url,
    ];

    const stdout = await this.run(args, 35_000);
    const parsed = JSON.parse(stdout) as YtDlpJsonEntry;
    const fallbackSource = inferSourceFromUrl(url, 'youtube');

    if (Array.isArray(parsed.entries)) {
      const tracks: Track[] = [];
      for (const entry of parsed.entries) {
        const mapped = this.mapEntryToTrack(entry, requester, fallbackSource);
        if (mapped) tracks.push(mapped);
      }

      if (tracks.length === 0) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, 'No playable tracks were found in that playlist.');
      }

      const artworkUrl = parsed.thumbnail ?? tracks[0]?.artworkUrl;
      return {
        kind: 'playlist',
        tracks,
        playlist: {
          name: parsed.title ?? parsed.playlist_title ?? 'Playlist',
          url,
          source: fallbackSource,
          artworkUrl,
          author: parsed.uploader ?? parsed.channel,
          totalCount: tracks.length,
          truncated: parsed.entries.length >= maxItems,
        },
      };
    }

    const track = this.mapEntryToTrack(parsed, requester, fallbackSource);
    if (!track) {
      throw new BotError(ErrorCode.TRACK_UNAVAILABLE, 'Could not extract metadata for that link.');
    }

    return {
      kind: 'track',
      tracks: [track],
    };
  }

  public async resolveStream(track: Track): Promise<StreamInfo> {
    const targetUrl = track.resolvedPlayableUrl ?? track.url;
    if (!isAllowedExtractorHost(targetUrl)) {
      throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'Unsupported track URL for stream extraction.');
    }

    const args = [
      ...this.baseArgs(),
      '-f',
      'bestaudio[ext=webm]/bestaudio[ext=m4a]/bestaudio/best',
      '--no-playlist',
      '--dump-single-json',
      '--skip-download',
      '--',
      targetUrl,
    ];

    const stdout = await this.run(args, LIMITS.STREAM_RESOLVE_TIMEOUT_MS);
    const info = JSON.parse(stdout) as YtDlpJsonEntry;
    if (!info.url) {
      throw new BotError(ErrorCode.STREAM_FAILED, 'No playable audio stream URL was returned.');
    }

    // Re-check resolved CDN URL for safety before passing to FFmpeg
    await assertSafeExternalUrl(info.url);

    const isLive = Boolean(info.is_live) || info.live_status === 'is_live' || track.isLive;

    return {
      url: info.url,
      isLive,
      source: track.resolvedSource ?? inferSourceFromUrl(targetUrl, track.source),
      headers: info.http_headers,
      // Extracted signed CDN URLs commonly expire within ~4-6 hours
      expiresAt: Date.now() + 3 * 60 * 60 * 1000,
      useFfmpegDirect: true,
    };
  }
}
