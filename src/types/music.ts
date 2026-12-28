export type AudioSource =
  | 'youtube'
  | 'youtube_music'
  | 'spotify'
  | 'soundcloud'
  | 'direct'
  | 'radio';

export type LoopMode = 'off' | 'track' | 'queue' | 'count';

export type PlayerTheme = 'midnight' | 'violet' | 'emerald' | 'sunset';

export type PlaybackStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'stopped';

export interface RequesterInfo {
  id: string;
  tag: string;
  displayName: string;
  avatarUrl?: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  url: string;
  source: AudioSource;
  /** Duration in milliseconds; 0 for live streams or unknown durations. */
  durationMs: number;
  artworkUrl?: string;
  isLive: boolean;
  album?: string;
  isrc?: string;
  requester: RequesterInfo;
  /** Resolved playable URL (e.g. YouTube/SoundCloud match for a Spotify metadata track). */
  resolvedPlayableUrl?: string;
  /** Provider that actually supplies the audio stream if different from `source`. */
  resolvedSource?: AudioSource;
  /** Extra search hint when lazily resolving a Spotify or playlist stub track. */
  searchQuery?: string;
  /** Set true when track came from autoplay or radio rather than direct user request. */
  isAutoplay?: boolean;
}

export interface SerializedTrack {
  title: string;
  artist: string;
  url: string;
  source: AudioSource;
  durationMs: number;
  artworkUrl?: string;
  isLive: boolean;
  album?: string;
  isrc?: string;
  searchQuery?: string;
}

export interface PlaylistMeta {
  name: string;
  url: string;
  source: AudioSource;
  artworkUrl?: string;
  author?: string;
  totalCount: number;
  truncated?: boolean;
  notice?: string;
}

export interface ResolveResult {
  kind: 'track' | 'playlist' | 'album';
  tracks: Track[];
  playlist?: PlaylistMeta;
  /** Honest note displayed to users (e.g., Spotify metadata resolution notice). */
  notice?: string;
}

export interface StreamInfo {
  url: string;
  isLive: boolean;
  source: AudioSource;
  /** Optional HTTP headers needed by ffmpeg (e.g. User-Agent). */
  headers?: Record<string, string>;
  /** Epoch ms when the stream URL is expected to expire. */
  expiresAt?: number;
  /** True if stream URL is an encoded file/stream ffmpeg reads directly; false if stdin piped. */
  useFfmpegDirect: boolean;
  /** Optional direct container/codec hint. */
  inputFormat?: string;
}

export interface LoopState {
  mode: LoopMode;
  /** Number of remaining replays when mode === 'count'. */
  remainingCount: number;
  /** Original count chosen when mode === 'count'. */
  initialCount: number;
}

export interface QueueSnapshot {
  current: Track | null;
  upcoming: Track[];
  history: Track[];
  loop: LoopState;
  shuffled: boolean;
  totalUpcomingDurationMs: number;
  hasUnknownDuration: boolean;
}

export interface RadioStation {
  id: string;
  name: string;
  genre: string;
  country: string;
  streamUrl: string;
  homepage?: string;
  artworkUrl?: string;
  bitrate?: number;
}

export interface LyricsResult {
  title: string;
  artist: string;
  plainLyrics?: string;
  syncedLyrics?: string;
  source: 'LRCLIB' | 'Genius';
  url?: string;
}

export interface SearchCacheEntry {
  userId: string;
  guildId: string;
  query: string;
  tracks: Track[];
  createdAt: number;
}
