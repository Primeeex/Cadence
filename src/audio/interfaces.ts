import type {
  AudioSource,
  LyricsResult,
  RadioStation,
  RequesterInfo,
  ResolveResult,
  StreamInfo,
  Track,
} from '../types/music.js';

export interface StreamProvider {
  readonly id: string;
  canResolveStream(track: Track): boolean;
  resolveStream(track: Track): Promise<StreamInfo>;
}

export interface SearchProvider {
  readonly id: string;
  search(query: string, requester: RequesterInfo, limit: number, source?: AudioSource): Promise<Track[]>;
  resolveUrl(url: string, requester: RequesterInfo, maxItems: number): Promise<ResolveResult>;
}

export interface MetadataResolver {
  readonly id: string;
  readonly isConfigured: boolean;
  resolveSpotifyUrl(url: string, requester: RequesterInfo, maxItems: number): Promise<ResolveResult>;
  getArtistTopTracks?(artistId: string, requester: RequesterInfo): Promise<Track[]>;
  searchTracks?(query: string, requester: RequesterInfo, limit: number): Promise<Track[]>;
}

export interface LyricsProvider {
  findLyrics(title: string, artist: string): Promise<LyricsResult | null>;
}

export interface RadioProvider {
  getFeaturedStations(): readonly RadioStation[];
  searchStations(query: string, limit?: number): Promise<RadioStation[]>;
  getStationById(id: string): Promise<RadioStation | null>;
}

export interface AutoplayProvider {
  findNextTrack(
    seedTrack: Track,
    recentUrls: ReadonlySet<string>,
    requester: RequesterInfo,
  ): Promise<Track | null>;
}
