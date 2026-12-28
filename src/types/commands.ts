import type {
  AutocompleteInteraction,
  ChatInputCommandInteraction,
  Client,
  SlashCommandBuilder,
  SlashCommandOptionsOnlyBuilder,
  SlashCommandSubcommandsOnlyBuilder,
} from 'discord.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { DatabaseService } from '../database/index.js';
import type { MusicManager } from '../music/musicManager.js';
import type { MusicResolver } from '../providers/musicResolver.js';
import type { LyricsProvider, RadioProvider } from '../audio/interfaces.js';
import type { CooldownManager } from '../utils/cooldown.js';
import type { SearchCacheEntry } from './music.js';

export type CommandCategory = 'playback' | 'queue' | 'library' | 'config' | 'utility';

export type AccessLevel = 'everyone' | 'voice' | 'dj' | 'admin';

export interface BotContext {
  client: Client;
  env: AppEnv;
  logger: AppLogger;
  db: DatabaseService;
  music: MusicManager;
  resolver: MusicResolver;
  lyrics: LyricsProvider;
  radio: RadioProvider;
  cooldowns: CooldownManager;
  searchCache: Map<string, SearchCacheEntry>;
  startedAt: number;
  commands: SlashCommand[];
}

export interface SlashCommand {
  data:
    | SlashCommandBuilder
    | SlashCommandOptionsOnlyBuilder
    | SlashCommandSubcommandsOnlyBuilder;
  category: CommandCategory;
  accessLevel: AccessLevel;
  /** Cooldown in milliseconds (per user per guild). */
  cooldownMs?: number;
  /** Requires user to be in a voice channel (and same VC as bot if connected). */
  requiresVoice?: boolean;
  /** Requires an active music player with a current track or queue. */
  requiresPlayer?: boolean;
  /** If true, bypasses restricted channel checks (e.g. /settings, /help). */
  bypassChannelRestriction?: boolean;
  execute: (interaction: ChatInputCommandInteraction, ctx: BotContext) => Promise<void>;
  autocomplete?: (interaction: AutocompleteInteraction, ctx: BotContext) => Promise<void>;
}
