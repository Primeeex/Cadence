import {
  AudioPlayerStatus,
  createAudioPlayer,
  NoSubscriberBehavior,
  VoiceConnectionStatus,
  type AudioPlayer,
  type VoiceConnection,
} from '@discordjs/voice';
import type { Message, SendableChannels, VoiceBasedChannel } from 'discord.js';
import { createFfmpegAudioResource, type AudioResourceHandle } from '../audio/ffmpegPipeline.js';
import { connectToVoiceChannel } from '../audio/voiceManager.js';
import { LIMITS } from '../config/constants.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { DatabaseService } from '../database/index.js';
import type { MusicResolver } from '../providers/musicResolver.js';
import type { GuildConfig } from '../types/database.js';
import type { LoopMode, PlaybackStatus, RequesterInfo, StreamInfo, Track } from '../types/music.js';
import { BotError, ErrorCode, formatUserError } from '../utils/errors.js';
import { MusicQueue, type AdvanceReason } from './queue.js';
import { buildPlayerComponents, buildPlayerEmbed } from '../embeds/player.embed.js';
import { buildInfoEmbed } from '../embeds/info.embed.js';

export interface PlayerDeps {
  env: AppEnv;
  logger: AppLogger;
  db: DatabaseService;
  resolver: MusicResolver;
  onDestroy: (guildId: string) => void;
}

/**
 * Independent, self-contained music player session for a single Discord guild.
 * Prevents leaks by carefully killing FFmpeg processes, clearing timers, and
 * destroying audio resources on every track transition, skip, stop, or disconnect.
 */
export class GuildPlayer {
  public readonly guildId: string;
  public readonly queue: MusicQueue;
  public readonly audioPlayer: AudioPlayer;

  public voiceChannelId: string | null = null;
  public textChannel: SendableChannels | null = null;
  public config: GuildConfig;

  private connection: VoiceConnection | null = null;
  private currentHandle: AudioResourceHandle | null = null;
  private currentStream: StreamInfo | null = null;
  private playerMessage: Message | null = null;

  private _volume: number;
  private _autoplay: boolean;
  private _mode247: boolean;
  private _status: PlaybackStatus = 'idle';

  private seekOffsetMs = 0;
  private lastStreamStartAt = 0;
  private pausedAccumulatedMs = 0;
  private pausedAt: number | null = null;

  private consecutiveErrors = 0;
  private transitioning = false;
  private destroyed = false;
  private suppressNextIdle = false;

  private idleTimer: NodeJS.Timeout | null = null;
  private playerUpdateTimer: NodeJS.Timeout | null = null;
  private progressRefreshInterval: NodeJS.Timeout | null = null;

  constructor(
    guildId: string,
    initialConfig: GuildConfig,
    private readonly deps: PlayerDeps,
  ) {
    this.guildId = guildId;
    this.config = initialConfig;
    this.queue = new MusicQueue(initialConfig.maxQueueSize);
    this.queue.setLoopMode(initialConfig.defaultRepeatMode);
    this._volume = initialConfig.defaultVolume;
    this._autoplay = initialConfig.defaultAutoplay;
    this._mode247 = initialConfig.mode247;

    this.audioPlayer = createAudioPlayer({
      behaviors: {
        noSubscriber: NoSubscriberBehavior.Pause,
      },
    });

    this.attachAudioPlayerEvents();
  }

  public get volume(): number {
    return this._volume;
  }

  public get autoplay(): boolean {
    return this._autoplay;
  }

  public get mode247(): boolean {
    return this._mode247;
  }

  public get status(): PlaybackStatus {
    return this._status;
  }

  public get isConnected(): boolean {
    return (
      this.connection !== null &&
      this.connection.state.status !== VoiceConnectionStatus.Destroyed &&
      this.connection.state.status !== VoiceConnectionStatus.Disconnected
    );
  }

  public get currentPositionMs(): number {
    const current = this.queue.current;
    if (!current || current.isLive || this._status === 'idle' || this._status === 'stopped') {
      return 0;
    }
    if (this.lastStreamStartAt === 0) return this.seekOffsetMs;
    const now = this._status === 'paused' && this.pausedAt ? this.pausedAt : Date.now();
    const elapsed = Math.max(0, now - this.lastStreamStartAt - this.pausedAccumulatedMs);
    const total = this.seekOffsetMs + elapsed;
    return current.durationMs > 0 ? Math.min(current.durationMs, total) : total;
  }

  public updateConfig(config: GuildConfig): void {
    this.config = config;
    this.queue.setMaxSize(config.maxQueueSize);
    this._mode247 = config.mode247;
  }

  public setTextChannel(channel: SendableChannels | null): void {
    if (!channel) return;
    this.textChannel = channel;
  }

  public async connect(voiceChannel: VoiceBasedChannel): Promise<void> {
    if (this.isConnected && this.voiceChannelId === voiceChannel.id) {
      return;
    }

    if (this.connection && this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      try {
        this.connection.destroy();
      } catch {
        // ignore
      }
      this.connection = null;
    }

    this.connection = await connectToVoiceChannel({
      channel: voiceChannel,
      logger: this.deps.logger,
      onDisconnectedPermanent: () => {
        if (this.destroyed) return;
        this.deps.logger.info({ guildId: this.guildId }, 'Cleaning up player after permanent voice disconnect');
        this.destroy();
      },
      onReconnected: () => {
        if (this.connection && this.connection.state.status === VoiceConnectionStatus.Ready) {
          this.connection.subscribe(this.audioPlayer);
        }
      },
    });

    this.voiceChannelId = voiceChannel.id;
    this.connection.subscribe(this.audioPlayer);
    this.cancelIdleTimer();
  }

  public async playTrack(track?: Track, seekMs = 0): Promise<void> {
    if (this.destroyed) return;
    if (this.transitioning && !track) return;

    const target = track ?? this.queue.startNext();
    if (!target) {
      this._status = 'idle';
      this.cleanupCurrentStream();
      this.scheduleIdleLeave();
      await this.syncPlayerMessage(false);
      return;
    }

    this.transitioning = true;
    this._status = 'loading';
    this.cancelIdleTimer();

    try {
      this.cleanupCurrentStream();

      const stream = await this.deps.resolver.resolvePlayableStream(target);
      if (this.destroyed) return;

      this.currentStream = stream;
      this.seekOffsetMs = Math.max(0, seekMs);
      this.pausedAccumulatedMs = 0;
      this.pausedAt = null;
      this.lastStreamStartAt = 0;

      const handle = createFfmpegAudioResource({
        stream,
        ffmpegPath: this.deps.env.FFMPEG_PATH,
        seekMs: this.seekOffsetMs,
        volumePercent: this._volume,
        logger: this.deps.logger,
        onStderrError: (stderr) => {
          this.deps.logger.warn(
            { guildId: this.guildId, track: target.title, stderr: stderr.slice(0, 300) },
            'Stream stderr warning',
          );
        },
      });

      this.currentHandle = handle;
      this.suppressNextIdle = false;
      this.audioPlayer.play(handle.resource);
      this.lastStreamStartAt = Date.now();
      this._status = 'playing';
      this.consecutiveErrors = 0;
      this.startProgressTimer();

      // Record play history asynchronously (never block playback)
      if (seekMs === 0) {
        this.deps.db.history
          .record({
            guildId: this.guildId,
            userId: target.requester.id,
            title: target.title,
            artist: target.artist,
            url: target.url,
            source: target.source,
            durationMs: target.durationMs,
            artworkUrl: target.artworkUrl,
            isLive: target.isLive,
          })
          .catch((err) => this.deps.logger.debug({ err }, 'Failed to record play history'));
      }

      await this.syncPlayerMessage(seekMs === 0);
    } catch (err) {
      this.consecutiveErrors += 1;
      this.deps.logger.warn(
        { err, guildId: this.guildId, track: target.title, consecutiveErrors: this.consecutiveErrors },
        'Track playback error',
      );
      await this.sendNotice(
        `Skipping **${target.title}**: ${formatUserError(err)}`,
        'warning',
      );
      this.cleanupCurrentStream();

      if (this.consecutiveErrors >= LIMITS.MAX_CONSECUTIVE_TRACK_ERRORS) {
        this.consecutiveErrors = 0;
        this._status = 'idle';
        await this.sendNotice(
          'Stopped playback after multiple consecutive track errors. Please try a different song or source.',
          'error',
        );
        this.scheduleIdleLeave();
        await this.syncPlayerMessage(false);
      } else {
        this.transitioning = false;
        await this.advanceAndPlay('error');
        return;
      }
    } finally {
      this.transitioning = false;
    }
  }

  private attachAudioPlayerEvents(): void {
    this.audioPlayer.on(AudioPlayerStatus.Playing, () => {
      if (this._status === 'paused' && this.pausedAt) {
        this.pausedAccumulatedMs += Date.now() - this.pausedAt;
        this.pausedAt = null;
      }
      this._status = 'playing';
      this.cancelIdleTimer();
      this.startProgressTimer();
      this.schedulePlayerMessageUpdate();
    });

    this.audioPlayer.on(AudioPlayerStatus.Paused, () => {
      if (!this.pausedAt) this.pausedAt = Date.now();
      this._status = 'paused';
      this.stopProgressTimer();
      this.schedulePlayerMessageUpdate();
    });

    this.audioPlayer.on(AudioPlayerStatus.Idle, () => {
      if (this.suppressNextIdle) {
        this.suppressNextIdle = false;
        return;
      }
      if (this.destroyed || this.transitioning) return;
      this.stopProgressTimer();
      void this.advanceAndPlay('ended');
    });

    this.audioPlayer.on('error', (error) => {
      this.deps.logger.warn({ err: error, guildId: this.guildId }, 'Discord audio player emitted error');
      if (this.destroyed) return;
      this.stopProgressTimer();
      void this.advanceAndPlay('error');
    });
  }

  public async advanceAndPlay(reason: AdvanceReason): Promise<Track | null> {
    if (this.destroyed) return null;

    const currentTrack = this.queue.current;
    const next = this.queue.advance(reason);

    if (next) {
      await this.playTrack(next, 0);
      return next;
    }

    // Queue ended: try Autoplay if enabled and we have a non-radio seed track
    if (
      this._autoplay &&
      reason !== 'error' &&
      currentTrack &&
      currentTrack.source !== 'radio' &&
      this.isConnected
    ) {
      const botRequester: RequesterInfo = {
        id: currentTrack.requester.id,
        tag: 'Autoplay',
        displayName: 'Autoplay',
      };
      const recommended = await this.deps.resolver.autoplay.findNextTrack(
        currentTrack,
        this.queue.getRecentUrls(),
        botRequester,
      );
      if (recommended) {
        this.queue.add(recommended);
        const started = this.queue.startNext();
        if (started) {
          await this.playTrack(started, 0);
          return started;
        }
      }
    }

    this.cleanupCurrentStream();
    this._status = 'idle';
    this.stopProgressTimer();
    this.scheduleIdleLeave();
    await this.syncPlayerMessage(false);
    return null;
  }

  public pause(): boolean {
    if (this._status !== 'playing') return false;
    const ok = this.audioPlayer.pause(true);
    if (ok) {
      this.pausedAt = Date.now();
      this._status = 'paused';
      this.stopProgressTimer();
      this.schedulePlayerMessageUpdate();
    }
    return ok;
  }

  public resume(): boolean {
    if (this._status !== 'paused') return false;
    const ok = this.audioPlayer.unpause();
    if (ok) {
      if (this.pausedAt) {
        this.pausedAccumulatedMs += Date.now() - this.pausedAt;
        this.pausedAt = null;
      }
      this._status = 'playing';
      this.startProgressTimer();
      this.schedulePlayerMessageUpdate();
    }
    return ok;
  }

  public async skip(): Promise<Track | null> {
    if (!this.queue.current) {
      throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'There is nothing playing right now to skip.');
    }
    this.suppressNextIdle = true;
    this.cleanupCurrentStream();
    this.audioPlayer.stop(true);
    return this.advanceAndPlay('skipped');
  }

  public async previous(): Promise<Track> {
    const prev = this.queue.previous();
    if (!prev) {
      if (this.queue.current && !this.queue.current.isLive) {
        await this.seek(0);
        return this.queue.current;
      }
      throw new BotError(ErrorCode.EMPTY_RESULTS, 'There is no previous track in history.');
    }
    this.suppressNextIdle = true;
    this.cleanupCurrentStream();
    this.audioPlayer.stop(true);
    await this.playTrack(prev, 0);
    return prev;
  }

  public async stop(): Promise<void> {
    this.suppressNextIdle = true;
    this.queue.clearAll();
    this.cleanupCurrentStream();
    this.audioPlayer.stop(true);
    this._status = 'stopped';
    this.seekOffsetMs = 0;
    this.lastStreamStartAt = 0;
    this.stopProgressTimer();
    this.scheduleIdleLeave();
    await this.syncPlayerMessage(false);
  }

  public setVolume(volumePercent: number): number {
    const clamped = Math.max(LIMITS.MIN_VOLUME, Math.min(LIMITS.MAX_VOLUME, Math.round(volumePercent)));
    this._volume = clamped;
    if (this.currentHandle?.resource.volume) {
      this.currentHandle.resource.volume.setVolume(clamped / 100);
    }
    this.schedulePlayerMessageUpdate();
    return clamped;
  }

  public setAutoplay(enabled: boolean): boolean {
    this._autoplay = enabled;
    this.schedulePlayerMessageUpdate();
    return this._autoplay;
  }

  public setMode247(enabled: boolean): boolean {
    this._mode247 = enabled;
    if (enabled) {
      this.cancelIdleTimer();
    } else if (this._status === 'idle' || this._status === 'stopped') {
      this.scheduleIdleLeave();
    }
    return this._mode247;
  }

  public setLoopMode(mode: LoopMode, count = 1) {
    const state = this.queue.setLoopMode(mode, count);
    this.schedulePlayerMessageUpdate();
    return state;
  }

  public cycleLoopMode() {
    const state = this.queue.cycleLoopMode();
    this.schedulePlayerMessageUpdate();
    return state;
  }

  public shuffle(): number {
    const count = this.queue.shuffle();
    this.schedulePlayerMessageUpdate();
    return count;
  }

  public async seek(targetMs: number): Promise<number> {
    const current = this.queue.current;
    if (!current) {
      throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'Nothing is currently playing.');
    }
    if (current.isLive || current.source === 'radio') {
      throw new BotError(ErrorCode.INVALID_ARGUMENT, 'Seeking is not available for live streams.');
    }
    const maxMs = current.durationMs > 0 ? Math.max(0, current.durationMs - 1000) : targetMs;
    const clamped = Math.max(0, Math.min(maxMs, Math.round(targetMs)));

    this.suppressNextIdle = true;
    this.audioPlayer.stop(true);
    await this.playTrack(current, clamped);
    return clamped;
  }

  public scheduleIdleLeave(): void {
    this.cancelIdleTimer();
    if (this._mode247 || this.destroyed) return;
    const delayMs = this.deps.env.IDLE_LEAVE_TIMEOUT_SEC * 1000;
    this.idleTimer = setTimeout(() => {
      if (this.destroyed || this._mode247) return;
      if (this._status === 'idle' || this._status === 'stopped') {
        void this.sendNotice('Left the voice channel due to inactivity.', 'info');
        this.destroy();
      }
    }, delayMs);
    this.idleTimer.unref?.();
  }

  public cancelIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  private startProgressTimer(): void {
    this.stopProgressTimer();
    // Periodically refresh progress bar on the single player message without spamming Discord API
    this.progressRefreshInterval = setInterval(() => {
      if (this.destroyed || this._status !== 'playing' || !this.playerMessage) return;
      void this.editExistingPlayerMessage();
    }, 15_000);
    this.progressRefreshInterval.unref?.();
  }

  private stopProgressTimer(): void {
    if (this.progressRefreshInterval) {
      clearInterval(this.progressRefreshInterval);
      this.progressRefreshInterval = null;
    }
  }

  private schedulePlayerMessageUpdate(): void {
    if (this.playerUpdateTimer) clearTimeout(this.playerUpdateTimer);
    this.playerUpdateTimer = setTimeout(() => {
      this.playerUpdateTimer = null;
      void this.editExistingPlayerMessage();
    }, LIMITS.PLAYER_UPDATE_DEBOUNCE_MS);
    this.playerUpdateTimer.unref?.();
  }

  private async editExistingPlayerMessage(): Promise<void> {
    if (!this.playerMessage || this.destroyed) return;
    try {
      const embed = buildPlayerEmbed(this);
      const components = buildPlayerComponents(this);
      await this.playerMessage.edit({ embeds: [embed], components });
    } catch {
      // Message was deleted or permissions lost; clear reference cleanly
      this.playerMessage = null;
    }
  }

  /**
   * Sends or updates the interactive player embed. When `forceNew` is true (new track started),
   * deletes the previous player message if `deleteOldPlayer` is enabled in guild settings.
   */
  public async syncPlayerMessage(forceNew: boolean): Promise<Message | null> {
    const channel = await this.resolveAnnouncementChannel();
    if (!channel || this.destroyed) return null;

    const embed = buildPlayerEmbed(this);
    const components = buildPlayerComponents(this);

    if (!forceNew && this.playerMessage) {
      try {
        await this.playerMessage.edit({ embeds: [embed], components });
        return this.playerMessage;
      } catch {
        this.playerMessage = null;
      }
    }

    if (forceNew && this.playerMessage && this.config.deleteOldPlayer) {
      try {
        await this.playerMessage.delete();
      } catch {
        // ignore missing manage messages or already deleted
      }
      this.playerMessage = null;
    }

    try {
      const sent = await channel.send({ embeds: [embed], components });
      this.playerMessage = sent;
      return sent;
    } catch (err) {
      this.deps.logger.warn({ err, guildId: this.guildId }, 'Failed to send player embed message');
      return null;
    }
  }

  private async resolveAnnouncementChannel(): Promise<SendableChannels | null> {
    if (this.config.announcementChannelId) {
      try {
        const fetched = this.textChannel?.client.channels.cache.get(this.config.announcementChannelId);
        if (fetched && fetched.isSendable()) {
          return fetched;
        }
      } catch {
        // fall back to active command channel
      }
    }
    return this.textChannel;
  }

  public async sendNotice(description: string, variant: 'info' | 'warning' | 'error' = 'info'): Promise<void> {
    const channel = await this.resolveAnnouncementChannel();
    if (!channel || this.destroyed) return;
    try {
      const embed = buildInfoEmbed(description, variant, this.config.playerTheme);
      await channel.send({ embeds: [embed] });
    } catch {
      // ignore if bot lost send permissions
    }
  }

  private cleanupCurrentStream(): void {
    if (this.currentHandle) {
      this.currentHandle.kill();
      this.currentHandle = null;
    }
    this.currentStream = null;
  }

  public get currentStreamInfo(): StreamInfo | null {
    return this.currentStream;
  }

  public destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    this.cancelIdleTimer();
    this.stopProgressTimer();
    if (this.playerUpdateTimer) {
      clearTimeout(this.playerUpdateTimer);
      this.playerUpdateTimer = null;
    }

    this.suppressNextIdle = true;
    this.cleanupCurrentStream();
    try {
      this.audioPlayer.stop(true);
    } catch {
      // ignore
    }

    if (this.connection && this.connection.state.status !== VoiceConnectionStatus.Destroyed) {
      try {
        this.connection.destroy();
      } catch {
        // ignore
      }
    }
    this.connection = null;
    this.voiceChannelId = null;
    this.playerMessage = null;
    this._status = 'stopped';
    this.queue.clearAll();
    this.deps.onDestroy(this.guildId);
  }
}
