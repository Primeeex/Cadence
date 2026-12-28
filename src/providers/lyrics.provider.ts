import type { LyricsProvider } from '../audio/interfaces.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { LyricsResult } from '../types/music.js';

interface LrcLibRecord {
  trackName?: string;
  artistName?: string;
  plainLyrics?: string | null;
  syncedLyrics?: string | null;
}

interface GeniusSearchResponse {
  response?: {
    hits?: Array<{
      result?: {
        title?: string;
        url?: string;
        primary_artist?: { name?: string };
      };
    }>;
  };
}

function cleanTrackQuery(rawTitle: string): string {
  return rawTitle
    .replace(/\s*\((?:official\s*(?:music\s*)?video|lyrics?|audio|visualizer|hd|4k|remastered.*?)\)/gi, '')
    .replace(/\s*\[(?:official\s*(?:music\s*)?video|lyrics?|audio|visualizer|hd|4k|mv)\]/gi, '')
    .replace(/\s*(?:ft\.?|feat\.?)\s+.*$/i, '')
    .trim();
}

/**
 * Legitimate lyrics provider using LRCLIB (open, keyless) as primary
 * and optional Genius metadata link fallback if `GENIUS_API_KEY` is configured.
 */
export class CompositeLyricsProvider implements LyricsProvider {
  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
  ) {}

  public async findLyrics(title: string, artist: string): Promise<LyricsResult | null> {
    const cleanedTitle = cleanTrackQuery(title);
    const cleanedArtist = artist.replace(/\s*-\s*topic$/i, '').trim();

    // 1. Try LRCLIB exact match
    try {
      const exactUrl = new URL('https://lrclib.net/api/get');
      exactUrl.searchParams.set('track_name', cleanedTitle);
      if (cleanedArtist && cleanedArtist !== 'Unknown Artist') {
        exactUrl.searchParams.set('artist_name', cleanedArtist);
      }

      const res = await fetch(exactUrl, {
        headers: { 'User-Agent': 'CadenceDiscordBot/1.0 (+https://github.com/Primeeex/cadence)' },
        signal: AbortSignal.timeout(8_000),
      });

      if (res.ok) {
        const record = (await res.json()) as LrcLibRecord;
        if (record.plainLyrics || record.syncedLyrics) {
          return {
            title: record.trackName ?? cleanedTitle,
            artist: record.artistName ?? cleanedArtist,
            plainLyrics: record.plainLyrics ?? undefined,
            syncedLyrics: record.syncedLyrics ?? undefined,
            source: 'LRCLIB',
          };
        }
      }
    } catch (err) {
      this.logger.debug({ err }, 'LRCLIB exact match failed');
    }

    // 2. Try LRCLIB search endpoint
    try {
      const searchUrl = new URL('https://lrclib.net/api/search');
      const query = cleanedArtist && cleanedArtist !== 'Unknown Artist'
        ? `${cleanedTitle} ${cleanedArtist}`
        : cleanedTitle;
      searchUrl.searchParams.set('q', query);

      const res = await fetch(searchUrl, {
        headers: { 'User-Agent': 'CadenceDiscordBot/1.0 (+https://github.com/Primeeex/cadence)' },
        signal: AbortSignal.timeout(8_000),
      });

      if (res.ok) {
        const records = (await res.json()) as LrcLibRecord[];
        const match = records.find((r) => Boolean(r.plainLyrics || r.syncedLyrics));
        if (match) {
          return {
            title: match.trackName ?? cleanedTitle,
            artist: match.artistName ?? cleanedArtist,
            plainLyrics: match.plainLyrics ?? undefined,
            syncedLyrics: match.syncedLyrics ?? undefined,
            source: 'LRCLIB',
          };
        }
      }
    } catch (err) {
      this.logger.warn({ err }, 'LRCLIB search failed');
    }

    // 3. Optional Genius fallback (provides official link without unauthorized scraping)
    if (this.env.GENIUS_API_KEY) {
      try {
        const url = new URL('https://api.genius.com/search');
        url.searchParams.set('q', `${cleanedTitle} ${cleanedArtist}`.trim());
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${this.env.GENIUS_API_KEY}` },
          signal: AbortSignal.timeout(8_000),
        });
        if (res.ok) {
          const data = (await res.json()) as GeniusSearchResponse;
          const hit = data.response?.hits?.[0]?.result;
          if (hit?.url) {
            return {
              title: hit.title ?? cleanedTitle,
              artist: hit.primary_artist?.name ?? cleanedArtist,
              source: 'Genius',
              url: hit.url,
            };
          }
        }
      } catch (err) {
        this.logger.warn({ err }, 'Genius API fallback failed');
      }
    }

    return null;
  }
}
