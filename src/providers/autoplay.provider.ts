import type { AutoplayProvider, SearchProvider } from '../audio/interfaces.js';
import type { AppLogger } from '../config/logger.js';
import type { RequesterInfo, Track } from '../types/music.js';

export class SmartAutoplayProvider implements AutoplayProvider {
  constructor(
    private readonly searchProvider: SearchProvider,
    private readonly logger: AppLogger,
  ) {}

  public async findNextTrack(
    seedTrack: Track,
    recentUrls: ReadonlySet<string>,
    requester: RequesterInfo,
  ): Promise<Track | null> {
    const cleanArtist = seedTrack.artist.replace(/\s*-\s*topic$/i, '').split(',')[0]?.trim() ?? '';
    const queries = [
      cleanArtist && cleanArtist !== 'Unknown Artist'
        ? `${cleanArtist} mix similar songs`
        : `${seedTrack.title} similar songs`,
      `${seedTrack.title} ${cleanArtist}`.trim(),
    ];

    for (const query of queries) {
      try {
        const candidates = await this.searchProvider.search(query, requester, 10);
        const pick = candidates.find((candidate) => {
          if (candidate.isLive) return false;
          if (candidate.url === seedTrack.url) return false;
          if (recentUrls.has(candidate.url)) return false;
          // Avoid picking exact duplicate title
          if (candidate.title.toLowerCase() === seedTrack.title.toLowerCase()) return false;
          return true;
        });

        if (pick) {
          return { ...pick, isAutoplay: true };
        }
      } catch (err) {
        this.logger.warn({ err, query }, 'Autoplay search candidate failed');
      }
    }

    return null;
  }
}
