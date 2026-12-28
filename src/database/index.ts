import type { PrismaClient } from '@prisma/client';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import { createPrismaClient } from './prisma.js';
import { GuildSettingsRepository } from './repositories/guildSettings.repo.js';
import { SavedQueueRepository } from './repositories/savedQueue.repo.js';
import { PlaylistRepository } from './repositories/playlist.repo.js';
import { FavoriteRepository } from './repositories/favorite.repo.js';
import { HistoryRepository } from './repositories/history.repo.js';
import { UserPreferenceRepository } from './repositories/userPreference.repo.js';

export class DatabaseService {
  public readonly prisma: PrismaClient;
  public readonly guildSettings: GuildSettingsRepository;
  public readonly savedQueues: SavedQueueRepository;
  public readonly playlists: PlaylistRepository;
  public readonly favorites: FavoriteRepository;
  public readonly history: HistoryRepository;
  public readonly userPreferences: UserPreferenceRepository;

  constructor(env: AppEnv, private readonly logger: AppLogger) {
    this.prisma = createPrismaClient(logger);
    this.guildSettings = new GuildSettingsRepository(this.prisma, {
      defaultVolume: env.DEFAULT_VOLUME,
      defaultMaxQueueSize: env.DEFAULT_MAX_QUEUE_SIZE,
    });
    this.savedQueues = new SavedQueueRepository(this.prisma);
    this.playlists = new PlaylistRepository(this.prisma);
    this.favorites = new FavoriteRepository(this.prisma);
    this.history = new HistoryRepository(this.prisma);
    this.userPreferences = new UserPreferenceRepository(this.prisma);
  }

  public async connect(): Promise<void> {
    await this.prisma.$connect();
    this.logger.info('Connected to PostgreSQL via Prisma');
  }

  public async disconnect(): Promise<void> {
    await this.prisma.$disconnect();
    this.logger.info('Disconnected from PostgreSQL');
  }
}
