import type { PrismaClient, UserPreference } from '@prisma/client';
import type { UserPreferencesDTO } from '../../types/database.js';
import type { AudioSource } from '../../types/music.js';
import { fromAudioSourceDb, toAudioSourceDb } from '../mappers.js';

export class UserPreferenceRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private map(row: UserPreference): UserPreferencesDTO {
    return {
      userId: row.userId,
      preferredSource: fromAudioSourceDb(row.preferredSource),
      compactPlayer: row.compactPlayer,
      language: row.language,
      showLyricsSynced: row.showLyricsSynced,
    };
  }

  public async getOrCreate(userId: string): Promise<UserPreferencesDTO> {
    const row = await this.prisma.userPreference.upsert({
      where: { userId },
      update: {},
      create: { userId },
    });
    return this.map(row);
  }

  public async update(
    userId: string,
    patch: Partial<{
      preferredSource: AudioSource;
      compactPlayer: boolean;
      language: string;
      showLyricsSynced: boolean;
    }>,
  ): Promise<UserPreferencesDTO> {
    await this.getOrCreate(userId);
    const row = await this.prisma.userPreference.update({
      where: { userId },
      data: {
        ...(patch.preferredSource !== undefined ? { preferredSource: toAudioSourceDb(patch.preferredSource) } : {}),
        ...(patch.compactPlayer !== undefined ? { compactPlayer: patch.compactPlayer } : {}),
        ...(patch.language !== undefined ? { language: patch.language } : {}),
        ...(patch.showLyricsSynced !== undefined ? { showLyricsSynced: patch.showLyricsSynced } : {}),
      },
    });
    return this.map(row);
  }
}
