import crypto from 'node:crypto';
import type { StreamProvider } from '../audio/interfaces.js';
import { ALLOWED_AUDIO_CONTENT_TYPES } from '../config/constants.js';
import type { AppEnv } from '../config/env.js';
import type { RequesterInfo, StreamInfo, Track } from '../types/music.js';
import { BotError, ErrorCode } from '../utils/errors.js';
import { assertSafeExternalUrl } from '../utils/url.js';

export class DirectAudioProvider implements StreamProvider {
  public readonly id = 'direct-http';

  constructor(private readonly env: AppEnv) {}

  public canResolveStream(track: Track): boolean {
    return track.source === 'direct' || track.source === 'radio';
  }

  public async createTrackFromUrl(rawUrl: string, requester: RequesterInfo): Promise<Track> {
    if (!this.env.ALLOW_DIRECT_AUDIO_URLS) {
      throw new BotError(
        ErrorCode.UNSUPPORTED_PLATFORM,
        'Direct audio URL playback is disabled by the bot administrator.',
      );
    }

    const safeUrl = await assertSafeExternalUrl(rawUrl);

    // Probe headers safely to confirm stream availability and content type
    let isLive = false;
    try {
      const head = await fetch(safeUrl, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(7_000),
      });

      const contentType = (head.headers.get('content-type') ?? '').toLowerCase();
      if (head.ok && contentType) {
        const matches = ALLOWED_AUDIO_CONTENT_TYPES.some((prefix) => contentType.startsWith(prefix));
        if (!matches) {
          throw new BotError(
            ErrorCode.INVALID_URL,
            `That link does not appear to be a playable audio stream (\`${contentType.split(';')[0]}\`).`,
          );
        }
      }
      if (!head.headers.get('content-length')) {
        isLive = safeUrl.pathname.toLowerCase().endsWith('.m3u8');
      }
    } catch (err) {
      if (err instanceof BotError) throw err;
      // Some Icecast/radio servers reject HEAD; allow FFmpeg to try directly after SSRF check
    }

    const lastSegment = decodeURIComponent(safeUrl.pathname.split('/').filter(Boolean).pop() ?? 'Direct Audio');
    const cleanTitle = lastSegment.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/[-_]+/g, ' ').trim() || 'Direct Audio';

    return {
      id: crypto.randomUUID(),
      title: cleanTitle,
      artist: safeUrl.hostname,
      url: safeUrl.toString(),
      source: 'direct',
      durationMs: 0,
      isLive,
      requester,
    };
  }

  public async resolveStream(track: Track): Promise<StreamInfo> {
    const safeUrl = await assertSafeExternalUrl(track.url);
    return {
      url: safeUrl.toString(),
      isLive: track.isLive || track.source === 'radio',
      source: track.source,
      headers: {
        'User-Agent': 'CadenceDiscordBot/1.0 (+https://github.com/Primeeex/cadence)',
      },
      useFfmpegDirect: true,
    };
  }
}
