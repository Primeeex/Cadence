import type { PlaylistTrack, PrismaClient } from '@prisma/client';
import { LIMITS } from '../../config/constants.js';
import type {
  PlaylistTrackDTO,
  SavedPlaylistDTO,
  SavedPlaylistSummaryDTO,
} from '../../types/database.js';
import type { AudioSource } from '../../types/music.js';
import { BotError, ErrorCode } from '../../utils/errors.js';
import { fromAudioSourceDb, toAudioSourceDb } from '../mappers.js';

function mapTrack(row: PlaylistTrack): PlaylistTrackDTO {
  return {
    id: row.id,
    playlistId: row.playlistId,
    position: row.position,
    title: row.title,
    artist: row.artist,
    url: row.url,
    source: fromAudioSourceDb(row.source),
    durationMs: row.durationMs,
    artworkUrl: row.artworkUrl,
    isLive: row.isLive,
    isrc: row.isrc,
    addedById: row.addedById,
    addedAt: row.addedAt,
  };
}

export class PlaylistRepository {
  constructor(private readonly prisma: PrismaClient) {}

  public async create(params: {
    userId: string;
    guildId?: string;
    name: string;
    description?: string;
    isPublic?: boolean;
  }): Promise<SavedPlaylistSummaryDTO> {
    const cleanName = params.name.trim().toLowerCase();
    const count = await this.prisma.savedPlaylist.count({ where: { userId: params.userId } });
    if (count >= LIMITS.MAX_PLAYLISTS_PER_USER) {
      throw new BotError(
        ErrorCode.QUEUE_FULL,
        `You have reached the maximum of **${LIMITS.MAX_PLAYLISTS_PER_USER}** saved playlists.`,
      );
    }

    const existing = await this.prisma.savedPlaylist.findUnique({
      where: { userId_name: { userId: params.userId, name: cleanName } },
    });
    if (existing) {
      throw new BotError(ErrorCode.INVALID_ARGUMENT, `You already have a playlist named **${cleanName}**.`);
    }

    const row = await this.prisma.savedPlaylist.create({
      data: {
        userId: params.userId,
        guildId: params.guildId ?? null,
        name: cleanName,
        description: params.description ?? null,
        isPublic: params.isPublic ?? false,
      },
    });

    return {
      id: row.id,
      userId: row.userId,
      guildId: row.guildId,
      name: row.name,
      description: row.description,
      isPublic: row.isPublic,
      trackCount: 0,
      updatedAt: row.updatedAt,
    };
  }

  public async listByUser(userId: string): Promise<SavedPlaylistSummaryDTO[]> {
    const rows = await this.prisma.savedPlaylist.findMany({
      where: { userId },
      include: { _count: { select: { tracks: true } } },
      orderBy: { updatedAt: 'desc' },
    });
    return rows.map((row) => ({
      id: row.id,
      userId: row.userId,
      guildId: row.guildId,
      name: row.name,
      description: row.description,
      isPublic: row.isPublic,
      trackCount: row._count.tracks,
      updatedAt: row.updatedAt,
    }));
  }

  public async getWithTracks(userId: string, name: string): Promise<SavedPlaylistDTO | null> {
    const row = await this.prisma.savedPlaylist.findUnique({
      where: { userId_name: { userId, name: name.trim().toLowerCase() } },
      include: { tracks: { orderBy: { position: 'asc' } } },
    });
    if (!row) return null;
    return {
      id: row.id,
      userId: row.userId,
      guildId: row.guildId,
      name: row.name,
      description: row.description,
      isPublic: row.isPublic,
      trackCount: row.tracks.length,
      updatedAt: row.updatedAt,
      tracks: row.tracks.map(mapTrack),
    };
  }

  public async addTracks(
    userId: string,
    name: string,
    tracks: Array<{
      title: string;
      artist: string;
      url: string;
      source: AudioSource;
      durationMs: number;
      artworkUrl?: string;
      isLive: boolean;
      isrc?: string;
    }>,
  ): Promise<{ added: number; total: number; playlistName: string }> {
    const playlist = await this.prisma.savedPlaylist.findUnique({
      where: { userId_name: { userId, name: name.trim().toLowerCase() } },
      include: { _count: { select: { tracks: true } } },
    });
    if (!playlist) {
      throw new BotError(ErrorCode.EMPTY_RESULTS, `Playlist **${name}** was not found.`);
    }

    const currentCount = playlist._count.tracks;
    const available = LIMITS.MAX_TRACKS_PER_PLAYLIST - currentCount;
    if (available <= 0) {
      throw new BotError(
        ErrorCode.QUEUE_FULL,
        `Playlist **${playlist.name}** already has the maximum of **${LIMITS.MAX_TRACKS_PER_PLAYLIST}** tracks.`,
      );
    }

    const toInsert = tracks.slice(0, available);
    await this.prisma.$transaction(async (tx) => {
      await tx.playlistTrack.createMany({
        data: toInsert.map((t, index) => ({
          playlistId: playlist.id,
          position: currentCount + index + 1,
          title: t.title,
          artist: t.artist,
          url: t.url,
          source: toAudioSourceDb(t.source),
          durationMs: t.durationMs,
          artworkUrl: t.artworkUrl ?? null,
          isLive: t.isLive,
          isrc: t.isrc ?? null,
          addedById: userId,
        })),
      });
      await tx.savedPlaylist.update({
        where: { id: playlist.id },
        data: { updatedAt: new Date() },
      });
    });

    return {
      added: toInsert.length,
      total: currentCount + toInsert.length,
      playlistName: playlist.name,
    };
  }

  public async removeTrackAt(userId: string, name: string, position: number): Promise<PlaylistTrackDTO> {
    const playlist = await this.prisma.savedPlaylist.findUnique({
      where: { userId_name: { userId, name: name.trim().toLowerCase() } },
      include: { tracks: { orderBy: { position: 'asc' } } },
    });
    if (!playlist) {
      throw new BotError(ErrorCode.EMPTY_RESULTS, `Playlist **${name}** was not found.`);
    }

    const target = playlist.tracks[position - 1];
    if (!target) {
      throw new BotError(
        ErrorCode.INVALID_ARGUMENT,
        `Invalid position **${position}**. This playlist has **${playlist.tracks.length}** tracks.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.playlistTrack.delete({ where: { id: target.id } });
      const remaining = playlist.tracks.filter((t) => t.id !== target.id);
      for (let i = 0; i < remaining.length; i++) {
        const item = remaining[i]!;
        if (item.position !== i + 1) {
          await tx.playlistTrack.update({
            where: { id: item.id },
            data: { position: i + 1 },
          });
        }
      }
    });

    return mapTrack(target);
  }

  public async delete(userId: string, name: string): Promise<boolean> {
    const res = await this.prisma.savedPlaylist.deleteMany({
      where: { userId, name: name.trim().toLowerCase() },
    });
    return res.count > 0;
  }
}
