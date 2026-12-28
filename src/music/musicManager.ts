import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { DatabaseService } from '../database/index.js';
import type { MusicResolver } from '../providers/musicResolver.js';
import { GuildPlayer } from './guildPlayer.js';

export interface MusicManagerStats {
  activePlayers: number;
  playingPlayers: number;
  totalQueuedTracks: number;
  connectedVoiceChannels: number;
}

/**
 * Multi-guild registry ensuring at most one independent `GuildPlayer` per Discord server
 * and clean shutdown of all active sessions.
 */
export class MusicManager {
  private readonly players = new Map<string, GuildPlayer>();

  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
    private readonly db: DatabaseService,
    private readonly resolver: MusicResolver,
  ) {}

  public get(guildId: string): GuildPlayer | undefined {
    return this.players.get(guildId);
  }

  public has(guildId: string): boolean {
    return this.players.has(guildId);
  }

  public async getOrCreate(guildId: string): Promise<GuildPlayer> {
    const existing = this.players.get(guildId);
    if (existing) return existing;

    const config = await this.db.guildSettings.getOrCreate(guildId);
    const player = new GuildPlayer(guildId, config, {
      env: this.env,
      logger: this.logger,
      db: this.db,
      resolver: this.resolver,
      onDestroy: (id) => {
        this.players.delete(id);
      },
    });
    this.players.set(guildId, player);
    return player;
  }

  public destroy(guildId: string): boolean {
    const player = this.players.get(guildId);
    if (!player) return false;
    player.destroy();
    this.players.delete(guildId);
    return true;
  }

  public destroyAll(): void {
    for (const player of [...this.players.values()]) {
      player.destroy();
    }
    this.players.clear();
  }

  public getStats(): MusicManagerStats {
    let playingPlayers = 0;
    let totalQueuedTracks = 0;
    let connectedVoiceChannels = 0;

    for (const player of this.players.values()) {
      if (player.status === 'playing' || player.status === 'loading') playingPlayers++;
      if (player.isConnected) connectedVoiceChannels++;
      totalQueuedTracks += player.queue.size + (player.queue.current ? 1 : 0);
    }

    return {
      activePlayers: this.players.size,
      playingPlayers,
      totalQueuedTracks,
      connectedVoiceChannels,
    };
  }
}
