import crypto from 'node:crypto';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { RequesterInfo, Track } from '../types/music.js';

interface YouTubeSearchItem {
  id?: { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: { high?: { url?: string }; medium?: { url?: string }; default?: { url?: string } };
  };
}

interface YouTubeSearchResponse {
  items?: YouTubeSearchItem[];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replaceAll('&amp;', '&')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>');
}

/**
 * Optional YouTube Data API v3 metadata enhancer used when `YOUTUBE_API_KEY` is configured.
 * Improves search speed and autoplay discovery without replacing the stream extractor.
 */
export class YouTubeApiProvider {
  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
  ) {}

  public get isConfigured(): boolean {
    return Boolean(this.env.YOUTUBE_API_KEY);
  }

  public async search(query: string, requester: RequesterInfo, limit = 10): Promise<Track[]> {
    if (!this.env.YOUTUBE_API_KEY) return [];

    const url = new URL('https://www.googleapis.com/youtube/v3/search');
    url.searchParams.set('part', 'snippet');
    url.searchParams.set('type', 'video');
    url.searchParams.set('videoCategoryId', '10'); // Music category
    url.searchParams.set('maxResults', String(Math.max(1, Math.min(25, limit))));
    url.searchParams.set('q', query);
    url.searchParams.set('key', this.env.YOUTUBE_API_KEY);

    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) {
        this.logger.warn({ status: res.status }, 'YouTube Data API search returned non-OK');
        return [];
      }
      const data = (await res.json()) as YouTubeSearchResponse;
      const tracks: Track[] = [];
      for (const item of data.items ?? []) {
        const videoId = item.id?.videoId;
        const snippet = item.snippet;
        if (!videoId || !snippet?.title) continue;
        const artworkUrl =
          snippet.thumbnails?.high?.url ??
          snippet.thumbnails?.medium?.url ??
          snippet.thumbnails?.default?.url;
        tracks.push({
          id: crypto.randomUUID(),
          title: decodeHtmlEntities(snippet.title),
          artist: decodeHtmlEntities(snippet.channelTitle ?? 'YouTube'),
          url: `https://www.youtube.com/watch?v=${videoId}`,
          source: 'youtube',
          durationMs: 0,
          artworkUrl,
          isLive: false,
          requester,
        });
      }
      return tracks;
    } catch (err) {
      this.logger.warn({ err }, 'YouTube Data API search error');
      return [];
    }
  }
}
