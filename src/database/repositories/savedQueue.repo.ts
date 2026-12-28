import { Prisma, type PrismaClient, type SavedQueue } from '@prisma/client';
import { LIMITS } from '../../config/constants.js';
import type { SavedQueueDTO } from '../../types/database.js';
import type { SerializedTrack } from '../../types/music.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

function parseTracksJson(value: Prisma.JsonValue): SerializedTrack[] {
  if (!Array.isArray(value)) return [];
  const results: SerializedTrack[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const obj = item as Record<string, unknown>;
    if (typeof obj.title !== 'string' || typeof obj.url !== 'string') continue;
    results.push({
      title: obj.title,
      artist: typeof obj.artist === 'string' ? obj.artist : 'Unknown Artist',
      url: obj.url,
      source:
        typeof obj.source === 'string' &&
        ['youtube', 'youtube_music', 'spotify', 'soundcloud', 'direct', 'radio'].includes(obj.source)
          ? (obj.source as SerializedTrack['source'])
          : 'youtube',
      durationMs: typeof obj.durationMs === 'number' && Number.isFinite(obj.durationMs) ? obj.durationMs : 0,
      artworkUrl: typeof obj.artworkUrl === 'string' ? obj.artworkUrl : undefined,
      isLive: Boolean(obj.isLive),
      album: typeof obj.album === 'string' ? obj.album : undefined,
      isrc: typeof obj.isrc === 'string' ? obj.isrc : undefined,
      searchQuery: typeof obj.searchQuery === 'string' ? obj.searchQuery : undefined,
    });
  }
  return results;
}

export class SavedQueueRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private map(row: SavedQueue): SavedQueueDTO {
    return {
      id: row.id,
      guildId: row.guildId,
      name: row.name,
      createdById: row.createdById,
      description: row.description,
      tracks: parseTracksJson(row.tracksJson),
      trackCount: row.trackCount,
      totalDurationMs: Number(row.totalDurationMs),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  public async save(params: {
    guildId: string;
    name: string;
    createdById: string;
    description?: string;
    tracks: SerializedTrack[];
  }): Promise<SavedQueueDTO> {
    const cleanName = params.name.trim().toLowerCase();
    const existing = await this.prisma.savedQueue.findUnique({
      where: { guildId_name: { guildId: params.guildId, name: cleanName } },
    });

    if (!existing) {
      const count = await this.prisma.savedQueue.count({ where: { guildId: params.guildId } });
      if (count >= LIMITS.MAX_SAVED_QUEUES_PER_GUILD) {
        throw new BotError(
          ErrorCode.QUEUE_FULL,
          `This server already has the maximum of **${LIMITS.MAX_SAVED_QUEUES_PER_GUILD}** saved queues.`,
        );
      }
    }

    const totalDurationMs = params.tracks.reduce(
      (sum, track) => (track.isLive || track.durationMs <= 0 ? sum : sum + BigInt(Math.round(track.durationMs))),
      0n,
    );

    const row = await this.prisma.savedQueue.upsert({
      where: { guildId_name: { guildId: params.guildId, name: cleanName } },
      update: {
        description: params.description ?? null,
        tracksJson: params.tracks as unknown as Prisma.InputJsonValue,
        trackCount: params.tracks.length,
        totalDurationMs,
      },
      create: {
        guildId: params.guildId,
        name: cleanName,
        createdById: params.createdById,
        description: params.description ?? null,
        tracksJson: params.tracks as unknown as Prisma.InputJsonValue,
        trackCount: params.tracks.length,
        totalDurationMs,
      },
    });

    return this.map(row);
  }

  public async findByName(guildId: string, name: string): Promise<SavedQueueDTO | null> {
    const row = await this.prisma.savedQueue.findUnique({
      where: { guildId_name: { guildId, name: name.trim().toLowerCase() } },
    });
    return row ? this.map(row) : null;
  }

  public async list(guildId: string): Promise<SavedQueueDTO[]> {
    const rows = await this.prisma.savedQueue.findMany({
      where: { guildId },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => this.map(row));
  }

  public async delete(guildId: string, name: string): Promise<boolean> {
    const res = await this.prisma.savedQueue.deleteMany({
      where: { guildId, name: name.trim().toLowerCase() },
    });
    return res.count > 0;
  }
}
