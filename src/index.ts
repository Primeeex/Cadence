import { Client, GatewayIntentBits } from 'discord.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { DatabaseService } from './database/index.js';
import { YtDlpProvider } from './providers/ytdlp.provider.js';
import { SpotifyMetadataProvider } from './providers/spotify.provider.js';
import { YouTubeApiProvider } from './providers/youtubeApi.provider.js';
import { DirectAudioProvider } from './providers/direct.provider.js';
import { RadioBrowserProvider } from './providers/radio.provider.js';
import { CompositeLyricsProvider } from './providers/lyrics.provider.js';
import { SmartAutoplayProvider } from './providers/autoplay.provider.js';
import { MusicResolver } from './providers/musicResolver.js';
import { MusicManager } from './music/musicManager.js';
import { CooldownManager } from './utils/cooldown.js';
import { ALL_COMMANDS, buildCommandMap } from './commands/index.js';
import { registerAllEvents } from './events/index.js';
import { LIMITS } from './config/constants.js';
import type { BotContext } from './types/commands.js';
import type { SearchCacheEntry } from './types/music.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);

  const client = new Client({
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildVoiceStates,
    ],
  });

  const db = new DatabaseService(env, logger);
  await db.connect();

  // Wire modular audio & metadata providers via dependency injection
  const ytdlp = new YtDlpProvider(env, logger);
  const spotify = new SpotifyMetadataProvider(env, logger);
  const youtubeApi = new YouTubeApiProvider(env, logger);
  const direct = new DirectAudioProvider(env);
  const radio = new RadioBrowserProvider(env, logger);
  const lyrics = new CompositeLyricsProvider(env, logger);
  const autoplay = new SmartAutoplayProvider(ytdlp, logger);
  const resolver = new MusicResolver(env, logger, ytdlp, spotify, youtubeApi, direct, autoplay);

  const music = new MusicManager(env, logger, db, resolver);
  const cooldowns = new CooldownManager();
  const searchCache = new Map<string, SearchCacheEntry>();
  const commandMap = buildCommandMap(ALL_COMMANDS);

  const ctx: BotContext = {
    client,
    env,
    logger,
    db,
    music,
    resolver,
    lyrics,
    radio,
    cooldowns,
    searchCache,
    startedAt: Date.now(),
    commands: ALL_COMMANDS,
  };

  registerAllEvents(ctx, commandMap);

  // Periodic housekeeping to avoid memory growth across long uptimes
  const cleanupTimer = setInterval(() => {
    cooldowns.prune();
    const cutoff = Date.now() - LIMITS.SEARCH_CACHE_TTL_MS;
    for (const [key, entry] of searchCache.entries()) {
      if (entry.createdAt < cutoff) searchCache.delete(key);
    }
  }, 60_000);
  cleanupTimer.unref?.();

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info({ signal }, 'Shutting down Cadence gracefully…');
    clearInterval(cleanupTimer);
    music.destroyAll();
    try {
      client.destroy();
    } catch {
      // ignore
    }
    try {
      await db.disconnect();
    } catch {
      // ignore
    }
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    logger.error({ err: reason }, 'Unhandled promise rejection');
  });
  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    void shutdown('uncaughtException');
  });

  await client.login(env.DISCORD_TOKEN);
}

bootstrap().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
