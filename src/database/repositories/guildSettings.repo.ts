import type { GuildSettings, PrismaClient } from '@prisma/client';
import { LIMITS } from '../../config/constants.js';
import type { GuildConfig, GuildConfigUpdate } from '../../types/database.js';
import { fromLoopModeDb, fromPlayerThemeDb, toLoopModeDb, toPlayerThemeDb } from '../mappers.js';

interface CacheEntry {
  config: GuildConfig;
  expiresAt: number;
}

export class GuildSettingsRepository {
  private readonly cache = new Map<string, CacheEntry>();

  constructor(
    private readonly prisma: PrismaClient,
    private readonly defaults: { defaultVolume: number; defaultMaxQueueSize: number },
  ) {}

  private map(row: GuildSettings): GuildConfig {
    return {
      guildId: row.guildId,
      djRoleId: row.djRoleId,
      defaultVolume: row.defaultVolume,
      maxQueueSize: row.maxQueueSize,
      defaultRepeatMode: fromLoopModeDb(row.defaultRepeatMode),
      defaultAutoplay: row.defaultAutoplay,
      mode247: row.mode247,
      mode247ChannelId: row.mode247ChannelId,
      mode247TextChannelId: row.mode247TextChannelId,
      announcementChannelId: row.announcementChannelId,
      deleteOldPlayer: row.deleteOldPlayer,
      restrictedChannelIds: row.restrictedChannelIds,
      language: row.language,
      playerTheme: fromPlayerThemeDb(row.playerTheme),
    };
  }

  public async getOrCreate(guildId: string): Promise<GuildConfig> {
    const now = Date.now();
    const cached = this.cache.get(guildId);
    if (cached && cached.expiresAt > now) {
      return cached.config;
    }

    const row = await this.prisma.guildSettings.upsert({
      where: { guildId },
      update: {},
      create: {
        guildId,
        defaultVolume: this.defaults.defaultVolume,
        maxQueueSize: this.defaults.defaultMaxQueueSize,
      },
    });

    const config = this.map(row);
    this.cache.set(guildId, { config, expiresAt: now + LIMITS.GUILD_SETTINGS_CACHE_TTL_MS });
    return config;
  }

  public async update(guildId: string, patch: GuildConfigUpdate): Promise<GuildConfig> {
    await this.getOrCreate(guildId);

    const row = await this.prisma.guildSettings.update({
      where: { guildId },
      data: {
        ...(patch.djRoleId !== undefined ? { djRoleId: patch.djRoleId } : {}),
        ...(patch.defaultVolume !== undefined ? { defaultVolume: patch.defaultVolume } : {}),
        ...(patch.maxQueueSize !== undefined ? { maxQueueSize: patch.maxQueueSize } : {}),
        ...(patch.defaultRepeatMode !== undefined
          ? { defaultRepeatMode: toLoopModeDb(patch.defaultRepeatMode) }
          : {}),
        ...(patch.defaultAutoplay !== undefined ? { defaultAutoplay: patch.defaultAutoplay } : {}),
        ...(patch.mode247 !== undefined ? { mode247: patch.mode247 } : {}),
        ...(patch.mode247ChannelId !== undefined ? { mode247ChannelId: patch.mode247ChannelId } : {}),
        ...(patch.mode247TextChannelId !== undefined ? { mode247TextChannelId: patch.mode247TextChannelId } : {}),
        ...(patch.announcementChannelId !== undefined ? { announcementChannelId: patch.announcementChannelId } : {}),
        ...(patch.deleteOldPlayer !== undefined ? { deleteOldPlayer: patch.deleteOldPlayer } : {}),
        ...(patch.restrictedChannelIds !== undefined ? { restrictedChannelIds: patch.restrictedChannelIds } : {}),
        ...(patch.language !== undefined ? { language: patch.language } : {}),
        ...(patch.playerTheme !== undefined ? { playerTheme: toPlayerThemeDb(patch.playerTheme) } : {}),
      },
    });

    const config = this.map(row);
    this.cache.set(guildId, { config, expiresAt: Date.now() + LIMITS.GUILD_SETTINGS_CACHE_TTL_MS });
    return config;
  }

  public async reset(guildId: string): Promise<GuildConfig> {
    const row = await this.prisma.guildSettings.upsert({
      where: { guildId },
      update: {
        djRoleId: null,
        defaultVolume: this.defaults.defaultVolume,
        maxQueueSize: this.defaults.defaultMaxQueueSize,
        defaultRepeatMode: toLoopModeDb('off'),
        defaultAutoplay: false,
        mode247: false,
        mode247ChannelId: null,
        mode247TextChannelId: null,
        announcementChannelId: null,
        deleteOldPlayer: true,
        restrictedChannelIds: [],
        language: 'en',
        playerTheme: toPlayerThemeDb('midnight'),
      },
      create: {
        guildId,
        defaultVolume: this.defaults.defaultVolume,
        maxQueueSize: this.defaults.defaultMaxQueueSize,
      },
    });

    const config = this.map(row);
    this.cache.set(guildId, { config, expiresAt: Date.now() + LIMITS.GUILD_SETTINGS_CACHE_TTL_MS });
    return config;
  }

  public async getAll247Guilds(): Promise<GuildConfig[]> {
    const rows = await this.prisma.guildSettings.findMany({
      where: {
        mode247: true,
        mode247ChannelId: { not: null },
      },
    });
    return rows.map((row) => this.map(row));
  }

  public invalidate(guildId: string): void {
    this.cache.delete(guildId);
  }
}
