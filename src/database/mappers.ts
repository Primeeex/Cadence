import { AudioSourceDb, LoopModeDb, PlayerThemeDb } from '@prisma/client';
import type { AudioSource, LoopMode, PlayerTheme } from '../types/music.js';

export function toLoopModeDb(mode: LoopMode): LoopModeDb {
  switch (mode) {
    case 'track':
      return LoopModeDb.TRACK;
    case 'queue':
      return LoopModeDb.QUEUE;
    case 'count':
      return LoopModeDb.COUNT;
    case 'off':
    default:
      return LoopModeDb.OFF;
  }
}

export function fromLoopModeDb(mode: LoopModeDb): LoopMode {
  switch (mode) {
    case LoopModeDb.TRACK:
      return 'track';
    case LoopModeDb.QUEUE:
      return 'queue';
    case LoopModeDb.COUNT:
      return 'count';
    case LoopModeDb.OFF:
    default:
      return 'off';
  }
}

export function toPlayerThemeDb(theme: PlayerTheme): PlayerThemeDb {
  switch (theme) {
    case 'violet':
      return PlayerThemeDb.VIOLET;
    case 'emerald':
      return PlayerThemeDb.EMERALD;
    case 'sunset':
      return PlayerThemeDb.SUNSET;
    case 'midnight':
    default:
      return PlayerThemeDb.MIDNIGHT;
  }
}

export function fromPlayerThemeDb(theme: PlayerThemeDb): PlayerTheme {
  switch (theme) {
    case PlayerThemeDb.VIOLET:
      return 'violet';
    case PlayerThemeDb.EMERALD:
      return 'emerald';
    case PlayerThemeDb.SUNSET:
      return 'sunset';
    case PlayerThemeDb.MIDNIGHT:
    default:
      return 'midnight';
  }
}

export function toAudioSourceDb(source: AudioSource): AudioSourceDb {
  switch (source) {
    case 'youtube_music':
      return AudioSourceDb.YOUTUBE_MUSIC;
    case 'spotify':
      return AudioSourceDb.SPOTIFY;
    case 'soundcloud':
      return AudioSourceDb.SOUNDCLOUD;
    case 'direct':
      return AudioSourceDb.DIRECT;
    case 'radio':
      return AudioSourceDb.RADIO;
    case 'youtube':
    default:
      return AudioSourceDb.YOUTUBE;
  }
}

export function fromAudioSourceDb(source: AudioSourceDb): AudioSource {
  switch (source) {
    case AudioSourceDb.YOUTUBE_MUSIC:
      return 'youtube_music';
    case AudioSourceDb.SPOTIFY:
      return 'spotify';
    case AudioSourceDb.SOUNDCLOUD:
      return 'soundcloud';
    case AudioSourceDb.DIRECT:
      return 'direct';
    case AudioSourceDb.RADIO:
      return 'radio';
    case AudioSourceDb.YOUTUBE:
    default:
      return 'youtube';
  }
}
