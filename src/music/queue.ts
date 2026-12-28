import crypto from 'node:crypto';
import { LIMITS } from '../config/constants.js';
import type {
  LoopMode,
  LoopState,
  QueueSnapshot,
  RequesterInfo,
  SerializedTrack,
  Track,
} from '../types/music.js';
import { BotError, ErrorCode } from '../utils/errors.js';
import { calcTotalDuration } from '../utils/time.js';

export type AdvanceReason = 'ended' | 'skipped' | 'error';

/**
 * Pure, deterministic per-guild music queue state machine.
 * Handles unlimited queue growth (subject to configurable guild maxQueueSize),
 * shuffle preserving current track, remove/move/clear, history stack,
 * serialization, and advanced repeat modes (off / track / queue / count).
 */
export class MusicQueue {
  private _current: Track | null = null;
  private _upcoming: Track[] = [];
  private _history: Track[] = [];
  private _loop: LoopState = { mode: 'off', remainingCount: 0, initialCount: 0 };
  private _shuffled = false;
  private maxSize: number;

  constructor(maxSize: number = 500) {
    this.maxSize = Math.max(1, Math.min(LIMITS.MAX_QUEUE_HARD_CAP, maxSize));
  }

  public get current(): Track | null {
    return this._current;
  }

  public get upcoming(): readonly Track[] {
    return this._upcoming;
  }

  public get history(): readonly Track[] {
    return this._history;
  }

  public get loop(): LoopState {
    return { ...this._loop };
  }

  public get shuffled(): boolean {
    return this._shuffled;
  }

  public get size(): number {
    return this._upcoming.length;
  }

  public get isEmpty(): boolean {
    return this._current === null && this._upcoming.length === 0;
  }

  public setMaxSize(maxSize: number): void {
    this.maxSize = Math.max(1, Math.min(LIMITS.MAX_QUEUE_HARD_CAP, maxSize));
  }

  public getMaxSize(): number {
    return this.maxSize;
  }

  /**
   * Adds a track to the upcoming queue. If `playNext` is true, inserts at index 0.
   */
  public add(track: Track, playNext = false): number {
    const totalCount = this._upcoming.length + (this._current ? 1 : 0);
    if (totalCount >= this.maxSize) {
      throw new BotError(
        ErrorCode.QUEUE_FULL,
        `The queue has reached its limit of **${this.maxSize}** tracks.`,
      );
    }
    if (playNext) {
      this._upcoming.unshift(track);
      return 1;
    }
    this._upcoming.push(track);
    return this._upcoming.length;
  }

  /**
   * Adds multiple tracks efficiently, respecting `maxSize`.
   * Returns how many were actually added and how many were skipped due to capacity.
   */
  public addMany(tracks: readonly Track[], playNext = false): { added: number; skipped: number } {
    if (tracks.length === 0) return { added: 0, skipped: 0 };
    const totalCount = this._upcoming.length + (this._current ? 1 : 0);
    const available = Math.max(0, this.maxSize - totalCount);
    if (available === 0) {
      throw new BotError(
        ErrorCode.QUEUE_FULL,
        `The queue has reached its limit of **${this.maxSize}** tracks.`,
      );
    }

    const accepted = tracks.slice(0, available);
    if (playNext) {
      this._upcoming.unshift(...accepted);
    } else {
      this._upcoming.push(...accepted);
    }
    return { added: accepted.length, skipped: tracks.length - accepted.length };
  }

  /**
   * Starts playing the first upcoming track when nothing is currently active.
   */
  public startNext(): Track | null {
    if (this._current) return this._current;
    const next = this._upcoming.shift() ?? null;
    this._current = next;
    return next;
  }

  /**
   * Transitions to the next track according to the reason (`ended`, `skipped`, or `error`)
   * and the active loop mode (`off`, `track`, `queue`, `count`).
   *
   * - `ended`: respects all loop modes (track replays infinitely; count replays while remaining > 0; queue rotates).
   * - `skipped`: intentionally advances past the current track (does NOT infinitely re-loop a skipped track; resets remaining count for current track).
   * - `error`: NEVER infinitely re-loops a failing track! Always advances and rotates only if queue loop has other tracks.
   */
  public advance(reason: AdvanceReason = 'ended'): Track | null {
    const previous = this._current;

    if (previous) {
      if (reason === 'ended') {
        if (this._loop.mode === 'track') {
          return previous;
        }
        if (this._loop.mode === 'count' && this._loop.remainingCount > 0) {
          this._loop.remainingCount -= 1;
          return previous;
        }
        if (this._loop.mode === 'queue') {
          this._upcoming.push(previous);
        }
      } else if (reason === 'skipped') {
        if (this._loop.mode === 'queue') {
          this._upcoming.push(previous);
        } else if (this._loop.mode === 'count') {
          this._loop.remainingCount = this._loop.initialCount;
        }
      } else if (reason === 'error') {
        // On error, only rotate to the back if other tracks exist so we don't spin on one broken track
        if (this._loop.mode === 'count') {
          this._loop.remainingCount = this._loop.initialCount;
        }
        if (this._loop.mode === 'queue' && this._upcoming.length > 0) {
          this._upcoming.push(previous);
        }
      }

      this.pushHistory(previous);
    }

    // If a count-loop finished all repeats for the ended track, reset remainingCount for the next track
    if (reason === 'ended' && this._loop.mode === 'count' && this._loop.remainingCount === 0) {
      this._loop.remainingCount = this._loop.initialCount;
    }

    const next = this._upcoming.shift() ?? null;
    this._current = next;
    return next;
  }

  /**
   * Plays the previous track from history, pushing the current track back to the front of upcoming.
   */
  public previous(): Track | null {
    const prev = this._history.pop() ?? null;
    if (!prev) return null;

    if (this._current) {
      this._upcoming.unshift(this._current);
    }
    this._current = prev;
    if (this._loop.mode === 'count') {
      this._loop.remainingCount = this._loop.initialCount;
    }
    return prev;
  }

  private pushHistory(track: Track): void {
    // Avoid duplicating back-to-back identical track IDs
    const last = this._history[this._history.length - 1];
    if (last && last.id === track.id) return;
    this._history.push(track);
    if (this._history.length > 50) {
      this._history.shift();
    }
  }

  /**
   * Fisher-Yates shuffle on the upcoming queue WITHOUT modifying the currently playing track.
   */
  public shuffle(rng: () => number = Math.random): number {
    for (let i = this._upcoming.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = this._upcoming[i]!;
      this._upcoming[i] = this._upcoming[j]!;
      this._upcoming[j] = tmp;
    }
    if (this._upcoming.length > 1) {
      this._shuffled = true;
    }
    return this._upcoming.length;
  }

  /**
   * Removes a track at 1-based position in the upcoming queue.
   */
  public remove(position: number): Track {
    const idx = position - 1;
    if (!Number.isInteger(position) || idx < 0 || idx >= this._upcoming.length) {
      throw new BotError(
        ErrorCode.INVALID_ARGUMENT,
        `Invalid queue position **${position}**. Choose a number between **1** and **${this._upcoming.length}**.`,
      );
    }
    const [removed] = this._upcoming.splice(idx, 1);
    return removed!;
  }

  /**
   * Moves a track from one 1-based position to another in the upcoming queue.
   */
  public move(fromPosition: number, toPosition: number): Track {
    const len = this._upcoming.length;
    if (!Number.isInteger(fromPosition) || fromPosition < 1 || fromPosition > len) {
      throw new BotError(
        ErrorCode.INVALID_ARGUMENT,
        `Invalid source position **${fromPosition}**. Choose a number between **1** and **${len}**.`,
      );
    }
    if (!Number.isInteger(toPosition) || toPosition < 1 || toPosition > len) {
      throw new BotError(
        ErrorCode.INVALID_ARGUMENT,
        `Invalid destination position **${toPosition}**. Choose a number between **1** and **${len}**.`,
      );
    }
    if (fromPosition === toPosition) {
      return this._upcoming[fromPosition - 1]!;
    }
    const [moved] = this._upcoming.splice(fromPosition - 1, 1);
    this._upcoming.splice(toPosition - 1, 0, moved!);
    return moved!;
  }

  /**
   * Clears all upcoming tracks while keeping the currently playing track intact.
   */
  public clearUpcoming(): number {
    const count = this._upcoming.length;
    this._upcoming = [];
    this._shuffled = false;
    return count;
  }

  /**
   * Clears current track, upcoming tracks, and resets shuffle state.
   */
  public clearAll(): void {
    this._current = null;
    this._upcoming = [];
    this._shuffled = false;
  }

  /**
   * Configures repeat mode: `'off' | 'track' | 'queue' | 'count'`.
   * For `'count'`, `repeatCount` is the number of extra times to replay the track.
   */
  public setLoopMode(mode: LoopMode, repeatCount = 1): LoopState {
    if (mode === 'count') {
      const safeCount = Math.max(1, Math.min(LIMITS.MAX_LOOP_COUNT, Math.floor(repeatCount)));
      this._loop = {
        mode: 'count',
        initialCount: safeCount,
        remainingCount: safeCount,
      };
    } else {
      this._loop = {
        mode,
        initialCount: 0,
        remainingCount: 0,
      };
    }
    return this.loop;
  }

  /**
   * Cycles through OFF -> TRACK -> QUEUE -> OFF for the interactive Repeat button.
   */
  public cycleLoopMode(): LoopState {
    if (this._loop.mode === 'off') return this.setLoopMode('track');
    if (this._loop.mode === 'track') return this.setLoopMode('queue');
    return this.setLoopMode('off');
  }

  public getRecentUrls(): Set<string> {
    const urls = new Set<string>();
    if (this._current) urls.add(this._current.url);
    for (const t of this._history) urls.add(t.url);
    for (const t of this._upcoming) urls.add(t.url);
    return urls;
  }

  public getSnapshot(): QueueSnapshot {
    const { totalMs, hasUnknown } = calcTotalDuration(this._upcoming);
    return {
      current: this._current,
      upcoming: [...this._upcoming],
      history: [...this._history],
      loop: this.loop,
      shuffled: this._shuffled,
      totalUpcomingDurationMs: totalMs,
      hasUnknownDuration: hasUnknown,
    };
  }

  /**
   * Serializes current + upcoming tracks for database persistence (`/savequeue`).
   */
  public serialize(): SerializedTrack[] {
    const list: Track[] = [];
    if (this._current) list.push(this._current);
    list.push(...this._upcoming);
    return list.map((track) => ({
      title: track.title,
      artist: track.artist,
      url: track.url,
      source: track.source,
      durationMs: track.durationMs,
      artworkUrl: track.artworkUrl,
      isLive: track.isLive,
      album: track.album,
      isrc: track.isrc,
      searchQuery: track.searchQuery,
    }));
  }

  /**
   * Restores serialized tracks with a requester attached (`/loadqueue`).
   */
  public static hydrateTracks(
    serialized: readonly SerializedTrack[],
    requester: RequesterInfo,
  ): Track[] {
    return serialized.map((s) => ({
      id: crypto.randomUUID(),
      title: s.title,
      artist: s.artist,
      url: s.url,
      source: s.source,
      durationMs: s.durationMs,
      artworkUrl: s.artworkUrl,
      isLive: s.isLive,
      album: s.album,
      isrc: s.isrc,
      searchQuery: s.searchQuery,
      requester,
    }));
  }
}
