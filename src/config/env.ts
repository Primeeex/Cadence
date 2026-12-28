import 'dotenv/config';
import { z } from 'zod';
import { DEFAULT_REPOSITORY_URL } from './constants.js';

const booleanFromEnv = (defaultValue: boolean) =>
  z
    .string()
    .optional()
    .transform((val) => {
      if (val === undefined || val === '') return defaultValue;
      return ['true', '1', 'yes', 'on'].includes(val.trim().toLowerCase());
    });

const optionalString = z
  .string()
  .optional()
  .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined));

export const envSchema = z.object({
  DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN is required'),
  DISCORD_CLIENT_ID: z.string().min(1, 'DISCORD_CLIENT_ID is required'),
  DISCORD_DEV_GUILD_ID: optionalString,

  DATABASE_URL: z
    .string()
    .min(1, 'DATABASE_URL is required')
    .refine(
      (url) => url.startsWith('postgresql://') || url.startsWith('postgres://'),
      'DATABASE_URL must be a valid PostgreSQL connection string',
    ),

  SPOTIFY_CLIENT_ID: optionalString,
  SPOTIFY_CLIENT_SECRET: optionalString,
  YOUTUBE_API_KEY: optionalString,
  GENIUS_API_KEY: optionalString,

  YTDLP_PATH: z.string().default('yt-dlp'),
  FFMPEG_PATH: z.string().default('ffmpeg'),
  YTDLP_COOKIES_FILE: optionalString,

  DEFAULT_SEARCH_SOURCE: z.enum(['youtube', 'youtubemusic', 'soundcloud']).default('youtube'),
  FALLBACK_SEARCH_SOURCE: z.enum(['soundcloud', 'youtube', 'none']).default('soundcloud'),

  RADIO_BROWSER_API_URL: z.string().url().default('https://de1.api.radio-browser.info'),

  NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  DEFAULT_VOLUME: z.coerce.number().int().min(0).max(100).default(75),
  DEFAULT_MAX_QUEUE_SIZE: z.coerce.number().int().min(10).max(2000).default(500),
  MAX_PLAYLIST_IMPORT_SIZE: z.coerce.number().int().min(10).max(1000).default(500),
  IDLE_LEAVE_TIMEOUT_SEC: z.coerce.number().int().min(15).max(3600).default(180),

  ALLOW_DIRECT_AUDIO_URLS: booleanFromEnv(true),
  BOT_REPOSITORY_URL: z.string().url().default(DEFAULT_REPOSITORY_URL),
  BOT_SUPPORT_URL: optionalString,
});

export type AppEnv = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return parsed.data;
}

export function loadDeployEnv(source: NodeJS.ProcessEnv = process.env) {
  const deploySchema = z.object({
    DISCORD_TOKEN: z.string().min(1, 'DISCORD_TOKEN is required'),
    DISCORD_CLIENT_ID: z.string().min(1, 'DISCORD_CLIENT_ID is required'),
    DISCORD_DEV_GUILD_ID: optionalString,
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    NODE_ENV: z.enum(['development', 'production', 'test']).default('production'),
  });
  const parsed = deploySchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid deploy environment configuration:\n${details}`);
  }
  return parsed.data;
}
