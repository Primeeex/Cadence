import { LIMITS } from '../config/constants.js';
import type { Track } from '../types/music.js';

/**
 * Formats milliseconds into `mm:ss` or `hh:mm:ss`. Returns `LIVE` for live streams.
 */
export function formatDuration(ms: number, isLive = false): string {
  if (isLive) return 'LIVE';
  if (!Number.isFinite(ms) || ms <= 0) return '0:00';

  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  }
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * Parses a human timestamp into milliseconds.
 * Supports:
 * - plain seconds: `90`, `90s`
 * - colon format: `1:30`, `01:02:03`
 * - unit strings: `1h 2m 30s`, `2m15s`, `45s`
 * Returns `null` if invalid or negative.
 */
export function parseTimestamp(input: string): number | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  // Reject negative values explicitly
  if (trimmed.startsWith('-')) return null;

  // Pure numeric seconds (e.g. "90" or "90.5")
  if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
    const seconds = Number(trimmed);
    return Number.isFinite(seconds) && seconds >= 0 ? Math.round(seconds * 1000) : null;
  }

  // Colon format hh:mm:ss or mm:ss
  if (/^\d+(?::\d{1,2}){1,2}$/.test(trimmed)) {
    const parts = trimmed.split(':').map((p) => Number(p));
    if (parts.length === 2) {
      const [m, s] = parts as [number, number];
      if (s >= 60) return null;
      return (m * 60 + s) * 1000;
    }
    if (parts.length === 3) {
      const [h, m, s] = parts as [number, number, number];
      if (m >= 60 || s >= 60) return null;
      return (h * 3600 + m * 60 + s) * 1000;
    }
  }

  // Unit tokens like "1h2m3s" or "2m 15s"
  const unitRegex = /(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?\s*(?:(\d+)\s*s)?$/;
  const match = unitRegex.exec(trimmed);
  if (match && (match[1] || match[2] || match[3])) {
    const fullCheck = /^(?:\d+\s*[hms]\s*)+$/.test(trimmed);
    if (!fullCheck) return null;
    const h = match[1] ? Number(match[1]) : 0;
    const m = match[2] ? Number(match[2]) : 0;
    const s = match[3] ? Number(match[3]) : 0;
    return (h * 3600 + m * 60 + s) * 1000;
  }

  return null;
}

/**
 * Renders a Unicode progress bar for the Discord player embed.
 */
export function buildProgressBar(
  currentMs: number,
  totalMs: number,
  length: number = LIMITS.PROGRESS_BAR_LENGTH,
  isLive = false,
): string {
  if (isLive || totalMs <= 0) {
    return `${'▬'.repeat(Math.max(1, length - 1))}🔴`;
  }
  const safeLength = Math.max(5, length);
  const ratio = Math.max(0, Math.min(1, currentMs / totalMs));
  const position = Math.min(safeLength - 1, Math.round(ratio * (safeLength - 1)));
  return `${'▬'.repeat(position)}🔘${'▬'.repeat(safeLength - 1 - position)}`;
}

/**
 * Calculates total duration for a list of tracks, tracking if any non-live track is unknown or live.
 */
export function calcTotalDuration(tracks: readonly Pick<Track, 'durationMs' | 'isLive'>[]): {
  totalMs: number;
  hasUnknown: boolean;
} {
  let totalMs = 0;
  let hasUnknown = false;
  for (const track of tracks) {
    if (track.isLive || track.durationMs <= 0) {
      hasUnknown = true;
    } else {
      totalMs += track.durationMs;
    }
  }
  return { totalMs, hasUnknown };
}

/**
 * Truncates text cleanly to Discord field/embed length caps.
 */
export function truncate(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  if (maxLength <= 3) return text.slice(0, maxLength);
  return `${text.slice(0, maxLength - 1)}…`;
}

/**
 * Formats uptime milliseconds into a compact string like `2d 4h 12m`.
 */
export function formatUptime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const minutes = Math.floor((totalSec % 3600) / 60);
  const seconds = totalSec % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (parts.length === 0 || seconds > 0) parts.push(`${seconds}s`);
  return parts.join(' ');
}
