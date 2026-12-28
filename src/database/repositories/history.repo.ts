import type { PlayHistory, PrismaClient } from '@prisma/client';
import { LIMITS } from '../../config/constants.js';
import type { PlayHistoryDTO } from '../../types/database.js';
import type { AudioSource } from '../../types/music.js';
import { fromAudioSourceDb, toAudioSourceDb } from '../mappers.js';

function mapHistory(row: PlayHistory): PlayHistoryDTO {
  return {
    id: row.id,
    guildId: row.guildId,
    userId: row.userId,
    title: row.title,
    artist: row.artist,
    url: row.url,
    source: fromAudioSourceDb(row.source),
    durationMs: row.durationMs,
    artworkUrl: row.artworkUrl,
    isLive: row.isLive,
    playedAt: row.playedAt,
  };
}

export class HistoryRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async record(params: {
    guildId: string;
    userId: string;
    title: string;
    artist: string;
    url: string;
    source: AudioSource;
    durationMs: number;
    artworkUrl?: string;
    isLive: boolean;
  }): Promise<void> {
    await this.prisma.playHistory.create({
      data: {
        guildId: params.guildId,
        userId: params.userId,
        title: params.title,
        artist: params.artist,
        url: params.url,
        source: toAudioSourceDb(params.source),
        durationMs: params.durationMs,
        artworkUrl: params.artworkUrl ?? null,
        isLive: params.isLive,
      },
    });

    // Keep history bounded per guild
    const overflow = await this.prisma.playHistory.findMany({
      where: { guildId: params.guildId },
      orderBy: { playedAt: 'desc' },
      skip: LIMITS.MAX_HISTORY_PER_GUILD,
      select: { id: true },
    });

    if (overflow.length > 0) {
      await this.prisma.playHistory.deleteMany({
        where: { id: { in: overflow.map((r) => r.id) } },
      });
    }
  }

  public async listByGuild(guildId: string, limit = 50): Promise<PlayHistoryDTO[]> {
    const rows = await this.prisma.playHistory.findMany({
      where: { guildId },
      orderBy: { playedAt: 'desc' },
      take: Math.min(LIMITS.MAX_HISTORY_PER_GUILD, Math.max(1, limit)),
    });
    return rows.map(mapHistory);
  }

  public async countAll(): Promise<number> {
    return this.prisma.playHistory.count();
  }
}
