import type { FavoriteTrack, PrismaClient } from '@prisma/client';
import { LIMITS } from '../../config/constants.js';
import type { FavoriteTrackDTO } from '../../types/database.js';
import type { AudioSource } from '../../types/music.js';
import { BotError, ErrorCode } from '../../utils/errors.js';
import { fromAudioSourceDb, toAudioSourceDb } from '../mappers.js';

function mapFavorite(row: FavoriteTrack): FavoriteTrackDTO {
  return {
    id: row.id,
    userId: row.userId,
    title: row.title,
    artist: row.artist,
    url: row.url,
    source: fromAudioSourceDb(row.source),
    durationMs: row.durationMs,
    artworkUrl: row.artworkUrl,
    isLive: row.isLive,
    isrc: row.isrc,
    createdAt: row.createdAt,
  };
}

export class FavoriteRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async add(params: {
    userId: string;
    title: string;
    artist: string;
    url: string;
    source: AudioSource;
    durationMs: number;
    artworkUrl?: string;
    isLive: boolean;
    isrc?: string;
  }): Promise<{ track: FavoriteTrackDTO; alreadyExisted: boolean }> {
    const existing = await this.prisma.favoriteTrack.findUnique({
      where: { userId_url: { userId: params.userId, url: params.url } },
    });
    if (existing) {
      return { track: mapFavorite(existing), alreadyExisted: true };
    }

    const count = await this.prisma.favoriteTrack.count({ where: { userId: params.userId } });
    if (count >= LIMITS.MAX_FAVORITES_PER_USER) {
      throw new BotError(
        ErrorCode.QUEUE_FULL,
        `You have reached the maximum of **${LIMITS.MAX_FAVORITES_PER_USER}** favorite tracks.`,
      );
    }

    const row = await this.prisma.favoriteTrack.create({
      data: {
        userId: params.userId,
        title: params.title,
        artist: params.artist,
        url: params.url,
        source: toAudioSourceDb(params.source),
        durationMs: params.durationMs,
        artworkUrl: params.artworkUrl ?? null,
        isLive: params.isLive,
        isrc: params.isrc ?? null,
      },
    });
    return { track: mapFavorite(row), alreadyExisted: false };
  }

  public async list(userId: string): Promise<FavoriteTrackDTO[]> {
    const rows = await this.prisma.favoriteTrack.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map(mapFavorite);
  }

  public async removeByIndex(userId: string, position: number): Promise<FavoriteTrackDTO> {
    const items = await this.list(userId);
    const target = items[position - 1];
    if (!target) {
      throw new BotError(
        ErrorCode.INVALID_ARGUMENT,
        `Invalid favorite number **${position}**. You have **${items.length}** favorites.`,
      );
    }
    await this.prisma.favoriteTrack.delete({ where: { id: target.id } });
    return target;
  }

  public async clear(userId: string): Promise<number> {
    const res = await this.prisma.favoriteTrack.deleteMany({ where: { userId } });
    return res.count;
  }
}
