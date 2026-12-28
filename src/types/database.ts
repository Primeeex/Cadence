import type { AudioSource, LoopMode, PlayerTheme, SerializedTrack } from './music.js';

export interface GuildConfig {
  guildId: string;
  djRoleId: string | null;
  defaultVolume: number;
  maxQueueSize: number;
  defaultRepeatMode: LoopMode;
  defaultAutoplay: boolean;
  mode247: boolean;
  mode247ChannelId: string | null;
  mode247TextChannelId: string | null;
  announcementChannelId: string | null;
  deleteOldPlayer: boolean;
  restrictedChannelIds: string[];
  language: string;
  playerTheme: PlayerTheme;
}

export interface GuildConfigUpdate {
  djRoleId?: string | null;
  defaultVolume?: number;
  maxQueueSize?: number;
  defaultRepeatMode?: LoopMode;
  defaultAutoplay?: boolean;
  mode247?: boolean;
  mode247ChannelId?: string | null;
  mode247TextChannelId?: string | null;
  announcementChannelId?: string | null;
  deleteOldPlayer?: boolean;
  restrictedChannelIds?: string[];
  language?: string;
  playerTheme?: PlayerTheme;
}

export interface SavedQueueDTO {
  id: string;
  guildId: string;
  name: string;
  createdById: string;
  description: string | null;
  tracks: SerializedTrack[];
  trackCount: number;
  totalDurationMs: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface SavedPlaylistSummaryDTO {
  id: string;
  userId: string;
  guildId: string | null;
  name: string;
  description: string | null;
  isPublic: boolean;
  trackCount: number;
  updatedAt: Date;
}

export interface PlaylistTrackDTO {
  id: string;
  playlistId: string;
  position: number;
  title: string;
  artist: string;
  url: string;
  source: AudioSource;
  durationMs: number;
  artworkUrl: string | null;
  isLive: boolean;
  isrc: string | null;
  addedById: string;
  addedAt: Date;
}

export interface SavedPlaylistDTO extends SavedPlaylistSummaryDTO {
  tracks: PlaylistTrackDTO[];
}

export interface FavoriteTrackDTO {
  id: string;
  userId: string;
  title: string;
  artist: string;
  url: string;
  source: AudioSource;
  durationMs: number;
  artworkUrl: string | null;
  isLive: boolean;
  isrc: string | null;
  createdAt: Date;
}

export interface PlayHistoryDTO {
  id: string;
  guildId: string;
  userId: string;
  title: string;
  artist: string;
  url: string;
  source: AudioSource;
  durationMs: number;
  artworkUrl: string | null;
  isLive: boolean;
  playedAt: Date;
}

export interface UserPreferencesDTO {
  userId: string;
  preferredSource: AudioSource;
  compactPlayer: boolean;
  language: string;
  showLyricsSynced: boolean;
}
