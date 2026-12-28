import type { AutoplayProvider, MetadataResolver, StreamProvider } from '../audio/interfaces.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type {
  AudioSource,
  RequesterInfo,
  ResolveResult,
  StreamInfo,
  Track,
} from '../types/music.js';
import { BotError, ErrorCode } from '../utils/errors.js';
import { classifyInput } from '../utils/url.js';
import type { DirectAudioProvider } from './direct.provider.js';
import type { YouTubeApiProvider } from './youtubeApi.provider.js';
import type { YtDlpProvider } from './ytdlp.provider.js';

/**
 * Unified music resolver coordinating Spotify metadata, YouTube/YT Music/SoundCloud
 * extraction (via yt-dlp + optional YouTube Data API), direct audio streams, and fallback search.
 */
export class MusicResolver {
  public readonly autoplay: AutoplayProvider;
  private readonly streamProviders: StreamProvider[];

  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
    private readonly ytdlp: YtDlpProvider,
    private readonly spotify: MetadataResolver,
    private readonly youtubeApi: YouTubeApiProvider,
    private readonly direct: DirectAudioProvider,
    autoplay: AutoplayProvider,
  ) {
    this.autoplay = autoplay;
    this.streamProviders = [this.direct, this.ytdlp];
  }

  public get spotifyEnabled(): boolean {
    return this.spotify.isConfigured;
  }

  public async search(
    query: string,
    requester: RequesterInfo,
    limit = 10,
    preferredSource?: AudioSource,
  ): Promise<Track[]> {
    const cleanQuery = query.trim();
    if (!cleanQuery) {
      throw new BotError(ErrorCode.INVALID_ARGUMENT, 'Please provide a search query or URL.');
    }

    // Use YouTube Data API v3 for fast metadata search when configured and searching YouTube
    if (
      this.youtubeApi.isConfigured &&
      (!preferredSource || preferredSource === 'youtube' || preferredSource === 'youtube_music')
    ) {
      const apiResults = await this.youtubeApi.search(cleanQuery, requester, limit);
      if (apiResults.length > 0) return apiResults;
    }

    const envPrimary: AudioSource =
      this.env.DEFAULT_SEARCH_SOURCE === 'youtubemusic'
        ? 'youtube_music'
        : this.env.DEFAULT_SEARCH_SOURCE;
    const primarySource: AudioSource = preferredSource ?? envPrimary;
    try {
      const results = await this.ytdlp.search(cleanQuery, requester, limit, primarySource);
      if (results.length > 0) return results;
    } catch (err) {
      this.logger.warn({ err, primarySource }, 'Primary search failed; checking fallback provider');
    }

    if (this.env.FALLBACK_SEARCH_SOURCE !== 'none' && this.env.FALLBACK_SEARCH_SOURCE !== primarySource) {
      return this.ytdlp.search(cleanQuery, requester, limit, this.env.FALLBACK_SEARCH_SOURCE);
    }

    return [];
  }

  public async resolve(rawInput: string, requester: RequesterInfo, maxItems?: number): Promise<ResolveResult> {
    const maxCap = Math.max(1, maxItems ?? this.env.MAX_PLAYLIST_IMPORT_SIZE);
    const classified = classifyInput(rawInput);

    switch (classified.kind) {
      case 'spotify_track':
      case 'spotify_album':
      case 'spotify_playlist':
      case 'spotify_artist':
        return this.spotify.resolveSpotifyUrl(classified.url, requester, maxCap);

      case 'youtube_video':
      case 'youtube_music':
      case 'youtube_playlist':
      case 'soundcloud_track':
      case 'soundcloud_playlist':
        return this.ytdlp.resolveUrl(classified.url, requester, maxCap);

      case 'direct_audio': {
        const track = await this.direct.createTrackFromUrl(classified.url, requester);
        return { kind: 'track', tracks: [track] };
      }

      case 'unsupported_url':
        throw new BotError(
          ErrorCode.UNSUPPORTED_PLATFORM,
          'That URL platform is not currently supported. Supported sources: YouTube, YouTube Music, Spotify (metadata), SoundCloud, and direct audio links.',
        );

      case 'search': {
        const tracks = await this.search(classified.query, requester, 5);
        const first = tracks[0];
        if (!first) {
          throw new BotError(
            ErrorCode.EMPTY_RESULTS,
            `No results found for **${classified.query}**.`,
          );
        }
        return { kind: 'track', tracks: [first] };
      }
    }
  }

  /**
   * Ensures a track has a playable audio stream URL (lazily matches Spotify metadata tracks
   * through YouTube/SoundCloud right before playback, avoiding wasteful bulk lookups on
   * 300-track Spotify playlist imports!).
   */
  public async resolvePlayableStream(track: Track): Promise<StreamInfo> {
    if (track.source === 'spotify' && !track.resolvedPlayableUrl) {
      const query = track.searchQuery ?? `${track.artist} - ${track.title} audio`;
      const matches = await this.search(query, track.requester, 5);
      const match = matches[0];
      if (!match) {
        throw new BotError(
          ErrorCode.TRACK_UNAVAILABLE,
          `Could not find a playable audio equivalent for **${track.title}** by **${track.artist}**.`,
        );
      }
      track.resolvedPlayableUrl = match.url;
      track.resolvedSource = match.source;
      if (track.durationMs <= 0 && match.durationMs > 0) {
        track.durationMs = match.durationMs;
      }
      if (!track.artworkUrl && match.artworkUrl) {
        track.artworkUrl = match.artworkUrl;
      }
    }

    for (const provider of this.streamProviders) {
      if (provider.canResolveStream(track)) {
        return provider.resolveStream(track);
      }
    }

    throw new BotError(
      ErrorCode.UNSUPPORTED_PLATFORM,
      `No audio stream provider is available for **${track.title}**.`,
    );
  }
}
