import type { PlayerTheme } from '../types/music.js';

export interface ThemePalette {
  name: string;
  primary: number;
  secondary: number;
  success: number;
  warning: number;
  error: number;
}

export const THEME_PALETTES: Record<PlayerTheme, ThemePalette> = {
  midnight: {
    name: 'Midnight',
    primary: 0x5865f2,
    secondary: 0x2b2d31,
    success: 0x57f287,
    warning: 0xfee75c,
    error: 0xed4245,
  },
  violet: {
    name: 'Violet',
    primary: 0x9b59b6,
    secondary: 0x3b2d4a,
    success: 0x2ecc71,
    warning: 0xf1c40f,
    error: 0xe74c3c,
  },
  emerald: {
    name: 'Emerald',
    primary: 0x10b981,
    secondary: 0x114033,
    success: 0x34d399,
    warning: 0xfbbf24,
    error: 0xf87171,
  },
  sunset: {
    name: 'Sunset',
    primary: 0xf97316,
    secondary: 0x451a03,
    success: 0x4ade80,
    warning: 0xfacc15,
    error: 0xef4444,
  },
};

export function getThemePalette(theme: PlayerTheme = 'midnight'): ThemePalette {
  return THEME_PALETTES[theme] ?? THEME_PALETTES.midnight;
}
