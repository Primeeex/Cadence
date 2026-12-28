import type { RadioProvider } from '../audio/interfaces.js';
import { CURATED_RADIO_STATIONS } from '../config/constants.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { RadioStation } from '../types/music.js';
import { assertSafeExternalUrl } from '../utils/url.js';

interface RadioBrowserStation {
  stationuuid: string;
  name: string;
  tags: string;
  country: string;
  url_resolved: string;
  homepage?: string;
  favicon?: string;
  bitrate?: number;
}

export class RadioBrowserProvider implements RadioProvider {
  private readonly cache = new Map<string, RadioStation>();

  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
  ) {
    for (const station of CURATED_RADIO_STATIONS) {
      this.cache.set(station.id, station);
    }
  }

  public getFeaturedStations(): readonly RadioStation[] {
    return CURATED_RADIO_STATIONS;
  }

  public async searchStations(query: string, limit = 10): Promise<RadioStation[]> {
    const trimmed = query.trim();
    if (!trimmed) return [...CURATED_RADIO_STATIONS];

    const localMatches = CURATED_RADIO_STATIONS.filter(
      (s) =>
        s.name.toLowerCase().includes(trimmed.toLowerCase()) ||
        s.genre.toLowerCase().includes(trimmed.toLowerCase()),
    );

    try {
      const apiUrl = new URL('/json/stations/search', this.env.RADIO_BROWSER_API_URL);
      apiUrl.searchParams.set('name', trimmed);
      apiUrl.searchParams.set('hidebroken', 'true');
      apiUrl.searchParams.set('order', 'votes');
      apiUrl.searchParams.set('reverse', 'true');
      apiUrl.searchParams.set('limit', String(Math.max(1, Math.min(20, limit))));

      const res = await fetch(apiUrl, {
        headers: {
          'User-Agent': 'CadenceDiscordBot/1.0 (+https://github.com/Primeeex/cadence)',
        },
        signal: AbortSignal.timeout(7_000),
      });

      if (!res.ok) {
        return localMatches.length > 0 ? localMatches : [...CURATED_RADIO_STATIONS];
      }

      const data = (await res.json()) as RadioBrowserStation[];
      const remote: RadioStation[] = [];
      for (const item of data) {
        if (!item.url_resolved || !item.name) continue;
        try {
          await assertSafeExternalUrl(item.url_resolved);
        } catch {
          continue; // skip unsafe or private-IP radio entries
        }
        const station: RadioStation = {
          id: `rb_${item.stationuuid.slice(0, 12)}`,
          name: item.name.trim(),
          genre: item.tags ? item.tags.split(',').slice(0, 3).join(', ') : 'Radio',
          country: item.country || 'Global',
          streamUrl: item.url_resolved,
          homepage: item.homepage || undefined,
          artworkUrl: item.favicon || undefined,
          bitrate: item.bitrate || undefined,
        };
        this.cache.set(station.id, station);
        remote.push(station);
      }

      return remote.length > 0 ? remote : localMatches;
    } catch (err) {
      this.logger.warn({ err }, 'Radio Browser lookup failed; falling back to curated stations');
      return localMatches.length > 0 ? localMatches : [...CURATED_RADIO_STATIONS];
    }
  }

  public async getStationById(id: string): Promise<RadioStation | null> {
    return this.cache.get(id) ?? null;
  }
}
