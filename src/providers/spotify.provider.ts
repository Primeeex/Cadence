import crypto from 'node:crypto';
import type { MetadataResolver } from '../audio/interfaces.js';
import type { AppEnv } from '../config/env.js';
import type { AppLogger } from '../config/logger.js';
import type { RequesterInfo, ResolveResult, Track } from '../types/music.js';
import { BotError, ErrorCode } from '../utils/errors.js';
import { parseSpotifyUrl, parseHttpUrl } from '../utils/url.js';
import { withRetry } from '../utils/retry.js';

interface SpotifyTokenResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
}

interface SpotifyImage {
  url: string;
}

interface SpotifyArtist {
  name: string;
}

interface SpotifyTrackObject {
  id: string;
  name: string;
  artists: SpotifyArtist[];
  duration_ms: number;
  external_urls?: { spotify?: string };
  album?: { name?: string; images?: SpotifyImage[] };
  external_ids?: { isrc?: string };
  is_local?: boolean;
}

interface SpotifyAlbumObject {
  id: string;
  name: string;
  artists: SpotifyArtist[];
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
  tracks: { items: SpotifyTrackObject[]; next: string | null; total: number };
}

interface SpotifyPlaylistObject {
  id: string;
  name: string;
  owner?: { display_name?: string };
  images?: SpotifyImage[];
  external_urls?: { spotify?: string };
  tracks: {
    items: Array<{ track: SpotifyTrackObject | null }>;
    next: string | null;
    total: number;
  };
}

interface SpotifySearchResponse {
  tracks?: { items: SpotifyTrackObject[] };
}

interface SpotifyArtistTopTracksResponse {
  tracks: SpotifyTrackObject[];
}

const SPOTIFY_NOTICE =
  'Spotify tracks are resolved by **metadata only** (direct Spotify streaming is not supported). Audio will be matched via your configured playback provider.';

export class SpotifyMetadataProvider implements MetadataResolver {
  public readonly id = 'spotify-web-api';
  private accessToken: string | null = null;
  private tokenExpiresAt = 0;

  constructor(
    private readonly env: AppEnv,
    private readonly logger: AppLogger,
  ) {}

  public get isConfigured(): boolean {
    return Boolean(this.env.SPOTIFY_CLIENT_ID && this.env.SPOTIFY_CLIENT_SECRET);
  }

  private async getToken(): Promise<string> {
    if (!this.isConfigured) {
      throw new BotError(
        ErrorCode.PROVIDER_NOT_CONFIGURED,
        'Spotify metadata integration is not configured on this bot. Set `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET` to enable Spotify link resolution.',
      );
    }

    if (this.accessToken && Date.now() < this.tokenExpiresAt - 30_000) {
      return this.accessToken;
    }

    const credentials = Buffer.from(
      `${this.env.SPOTIFY_CLIENT_ID}:${this.env.SPOTIFY_CLIENT_SECRET}`,
      'utf8',
    ).toString('base64');

    const response = await withRetry(
      async () => {
        const res = await fetch('https://accounts.spotify.com/api/token', {
          method: 'POST',
          headers: {
            Authorization: `Basic ${credentials}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: 'grant_type=client_credentials',
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) {
          throw new Error(`Spotify token error: ${res.status}`);
        }
        return (await res.json()) as SpotifyTokenResponse;
      },
      { retries: 2, baseDelayMs: 400 },
    );

    this.accessToken = response.access_token;
    this.tokenExpiresAt = Date.now() + response.expires_in * 1000;
    return this.accessToken;
  }

  private async apiGet<T>(url: string): Promise<T> {
    const token = await this.getToken();
    return withRetry(
      async () => {
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(12_000),
        });

        if (res.status === 404) {
          throw new BotError(
            ErrorCode.TRACK_UNAVAILABLE,
            'That Spotify track, album, or playlist could not be found (it may be private or removed).',
          );
        }
        if (res.status === 429) {
          throw new BotError(
            ErrorCode.RATE_LIMITED,
            'Spotify Web API is rate-limiting requests right now. Please try again shortly.',
          );
        }
        if (res.status === 401 || res.status === 403) {
          this.accessToken = null;
          throw new BotError(
            ErrorCode.PRIVATE_PLAYLIST,
            'Spotify refused access to this resource. Private playlists cannot be read.',
          );
        }
        if (!res.ok) {
          throw new Error(`Spotify API HTTP ${res.status}`);
        }
        return (await res.json()) as T;
      },
      {
        retries: 2,
        baseDelayMs: 500,
        shouldRetry: (err) => !(err instanceof BotError),
      },
    );
  }

  private mapTrack(
    item: SpotifyTrackObject,
    requester: RequesterInfo,
    fallbackAlbum?: { name?: string; artworkUrl?: string },
  ): Track | null {
    if (!item || item.is_local || !item.name) return null;
    const artist = item.artists.map((a) => a.name).filter(Boolean).join(', ') || 'Unknown Artist';
    const spotifyUrl = item.external_urls?.spotify ?? `https://open.spotify.com/track/${item.id}`;
    const artworkUrl = item.album?.images?.[0]?.url ?? fallbackAlbum?.artworkUrl;

    return {
      id: crypto.randomUUID(),
      title: item.name,
      artist,
      url: spotifyUrl,
      source: 'spotify',
      durationMs: Math.max(0, item.duration_ms ?? 0),
      artworkUrl,
      isLive: false,
      album: item.album?.name ?? fallbackAlbum?.name,
      isrc: item.external_ids?.isrc,
      requester,
      searchQuery: `${artist} - ${item.name} audio`,
    };
  }

  public async resolveSpotifyUrl(
    rawUrl: string,
    requester: RequesterInfo,
    maxItems: number,
  ): Promise<ResolveResult> {
    const parsedUrl = parseHttpUrl(rawUrl);
    if (!parsedUrl) {
      throw new BotError(ErrorCode.INVALID_URL, 'Invalid Spotify URL.');
    }
    const classified = parseSpotifyUrl(parsedUrl);
    if (!classified) {
      throw new BotError(ErrorCode.INVALID_URL, 'Unsupported Spotify URL format.');
    }

    if (classified.kind === 'spotify_track') {
      const data = await this.apiGet<SpotifyTrackObject>(
        `https://api.spotify.com/v1/tracks/${classified.id}`,
      );
      const track = this.mapTrack(data, requester);
      if (!track) {
        throw new BotError(ErrorCode.TRACK_UNAVAILABLE, 'This Spotify track is unavailable.');
      }
      return { kind: 'track', tracks: [track], notice: SPOTIFY_NOTICE };
    }

    if (classified.kind === 'spotify_album') {
      const album = await this.apiGet<SpotifyAlbumObject>(
        `https://api.spotify.com/v1/albums/${classified.id}`,
      );
      const artworkUrl = album.images?.[0]?.url;
      const tracks: Track[] = [];
      let nextUrl: string | null = album.tracks.next;

      for (const item of album.tracks.items) {
        if (tracks.length >= maxItems) break;
        const mapped = this.mapTrack(item, requester, { name: album.name, artworkUrl });
        if (mapped) tracks.push(mapped);
      }

      while (nextUrl && tracks.length < maxItems) {
        const page = await this.apiGet<{ items: SpotifyTrackObject[]; next: string | null }>(nextUrl);
        for (const item of page.items) {
          if (tracks.length >= maxItems) break;
          const mapped = this.mapTrack(item, requester, { name: album.name, artworkUrl });
          if (mapped) tracks.push(mapped);
        }
        nextUrl = page.next;
      }

      if (tracks.length === 0) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, 'No playable tracks were found in that Spotify album.');
      }

      return {
        kind: 'album',
        tracks,
        notice: SPOTIFY_NOTICE,
        playlist: {
          name: album.name,
          url: album.external_urls?.spotify ?? classified.url,
          source: 'spotify',
          artworkUrl,
          author: album.artists.map((a) => a.name).join(', '),
          totalCount: tracks.length,
          truncated: album.tracks.total > maxItems,
          notice: SPOTIFY_NOTICE,
        },
      };
    }

    if (classified.kind === 'spotify_playlist') {
      const playlist = await this.apiGet<SpotifyPlaylistObject>(
        `https://api.spotify.com/v1/playlists/${classified.id}`,
      );
      const artworkUrl = playlist.images?.[0]?.url;
      const tracks: Track[] = [];
      let nextUrl: string | null = playlist.tracks.next;

      for (const entry of playlist.tracks.items) {
        if (tracks.length >= maxItems) break;
        if (!entry?.track) continue;
        const mapped = this.mapTrack(entry.track, requester);
        if (mapped) tracks.push(mapped);
      }

      while (nextUrl && tracks.length < maxItems) {
        const page = await this.apiGet<{
          items: Array<{ track: SpotifyTrackObject | null }>;
          next: string | null;
        }>(nextUrl);
        for (const entry of page.items) {
          if (tracks.length >= maxItems) break;
          if (!entry?.track) continue;
          const mapped = this.mapTrack(entry.track, requester);
          if (mapped) tracks.push(mapped);
        }
        nextUrl = page.next;
      }

      if (tracks.length === 0) {
        throw new BotError(
          ErrorCode.EMPTY_RESULTS,
          'No playable tracks were found in that Spotify playlist.',
        );
      }

      return {
        kind: 'playlist',
        tracks,
        notice: SPOTIFY_NOTICE,
        playlist: {
          name: playlist.name,
          url: playlist.external_urls?.spotify ?? classified.url,
          source: 'spotify',
          artworkUrl,
          author: playlist.owner?.display_name,
          totalCount: tracks.length,
          truncated: playlist.tracks.total > maxItems,
          notice: SPOTIFY_NOTICE,
        },
      };
    }

    if (classified.kind === 'spotify_artist') {
      const tracks = await this.getArtistTopTracks(classified.id, requester);
      if (tracks.length === 0) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, 'No top tracks were found for that Spotify artist.');
      }
      return {
        kind: 'playlist',
        tracks: tracks.slice(0, maxItems),
        notice: SPOTIFY_NOTICE,
        playlist: {
          name: `${tracks[0]?.artist ?? 'Artist'} — Top Tracks`,
          url: classified.url,
          source: 'spotify',
          artworkUrl: tracks[0]?.artworkUrl,
          totalCount: Math.min(tracks.length, maxItems),
          notice: SPOTIFY_NOTICE,
        },
      };
    }

    throw new BotError(ErrorCode.UNSUPPORTED_PLATFORM, 'Unsupported Spotify resource type.');
  }

  public async getArtistTopTracks(artistId: string, requester: RequesterInfo): Promise<Track[]> {
    const data = await this.apiGet<SpotifyArtistTopTracksResponse>(
      `https://api.spotify.com/v1/artists/${artistId}/top-tracks?market=US`,
    );
    const out: Track[] = [];
    for (const item of data.tracks) {
      const mapped = this.mapTrack(item, requester);
      if (mapped) out.push(mapped);
    }
    return out;
  }

  public async searchTracks(query: string, requester: RequesterInfo, limit: number): Promise<Track[]> {
    if (!this.isConfigured) return [];
    try {
      const safeLimit = Math.max(1, Math.min(10, limit));
      const data = await this.apiGet<SpotifySearchResponse>(
        `https://api.spotify.com/v1/search?q=${encodeURIComponent(query)}&type=track&limit=${safeLimit}`,
      );
      const tracks: Track[] = [];
      for (const item of data.tracks?.items ?? []) {
        const mapped = this.mapTrack(item, requester);
        if (mapped) tracks.push(mapped);
      }
      return tracks;
    } catch (err) {
      this.logger.warn({ err }, 'Spotify track search failed');
      return [];
    }
  }
}
