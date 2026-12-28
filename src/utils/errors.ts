export enum ErrorCode {
  INVALID_URL = 'INVALID_URL',
  UNSUPPORTED_PLATFORM = 'UNSUPPORTED_PLATFORM',
  TRACK_UNAVAILABLE = 'TRACK_UNAVAILABLE',
  PRIVATE_PLAYLIST = 'PRIVATE_PLAYLIST',
  EMPTY_RESULTS = 'EMPTY_RESULTS',
  STREAM_FAILED = 'STREAM_FAILED',
  STREAM_EXPIRED = 'STREAM_EXPIRED',
  NETWORK_ERROR = 'NETWORK_ERROR',
  VOICE_CONNECTION_FAILED = 'VOICE_CONNECTION_FAILED',
  MISSING_PERMISSIONS = 'MISSING_PERMISSIONS',
  NOT_IN_VOICE = 'NOT_IN_VOICE',
  WRONG_VOICE_CHANNEL = 'WRONG_VOICE_CHANNEL',
  NO_ACTIVE_PLAYER = 'NO_ACTIVE_PLAYER',
  QUEUE_FULL = 'QUEUE_FULL',
  INVALID_ARGUMENT = 'INVALID_ARGUMENT',
  RATE_LIMITED = 'RATE_LIMITED',
  COOLDOWN = 'COOLDOWN',
  PROVIDER_NOT_CONFIGURED = 'PROVIDER_NOT_CONFIGURED',
  DATABASE_ERROR = 'DATABASE_ERROR',
  UNKNOWN = 'UNKNOWN',
}

export class BotError extends Error {
  public readonly code: ErrorCode;
  public readonly userMessage: string;
  public override readonly cause?: unknown;

  constructor(code: ErrorCode, userMessage: string, cause?: unknown) {
    super(userMessage);
    this.name = 'BotError';
    this.code = code;
    this.userMessage = userMessage;
    this.cause = cause;
  }
}

/**
 * Classifies raw stderr/error messages from audio providers (yt-dlp, Spotify, ffmpeg, etc.)
 * into safe, structured `BotError` values without leaking internal details to users.
 */
export function classifyProviderError(error: unknown, contextLabel = 'source'): BotError {
  if (error instanceof BotError) return error;

  const message =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const lower = message.toLowerCase();

  if (lower.includes('private') || lower.includes('login required') || lower.includes('sign in to confirm')) {
    return new BotError(
      ErrorCode.PRIVATE_PLAYLIST,
      `This content is private or requires authentication on ${contextLabel}.`,
      error,
    );
  }
  if (
    lower.includes('video unavailable') ||
    lower.includes('not available') ||
    lower.includes('has been removed') ||
    lower.includes('deleted') ||
    lower.includes('copyright') ||
    lower.includes('geo') ||
    lower.includes('age-restricted') ||
    lower.includes('404')
  ) {
    return new BotError(
      ErrorCode.TRACK_UNAVAILABLE,
      `This track or playlist is unavailable, removed, or region-restricted on ${contextLabel}.`,
      error,
    );
  }
  if (lower.includes('429') || lower.includes('too many requests') || lower.includes('rate limit')) {
    return new BotError(
      ErrorCode.RATE_LIMITED,
      `${contextLabel} is temporarily rate-limiting requests. Please try again shortly.`,
      error,
    );
  }
  if (lower.includes('403') || lower.includes('expired') || lower.includes('forbidden')) {
    return new BotError(
      ErrorCode.STREAM_EXPIRED,
      'The audio stream expired or access was denied. Try re-queuing the track.',
      error,
    );
  }
  if (lower.includes('enoent') && lower.includes('yt-dlp')) {
    return new BotError(
      ErrorCode.PROVIDER_NOT_CONFIGURED,
      'Audio extractor (`yt-dlp`) is not installed or not available on the server.',
      error,
    );
  }
  if (
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('enotfound') ||
    lower.includes('fetch failed') ||
    lower.includes('network') ||
    lower.includes('timed out')
  ) {
    return new BotError(
      ErrorCode.NETWORK_ERROR,
      `A network interruption occurred while contacting ${contextLabel}. Please try again.`,
      error,
    );
  }

  return new BotError(
    ErrorCode.STREAM_FAILED,
    `Could not load audio from ${contextLabel}. Please try a different query or link.`,
    error,
  );
}

/**
 * Converts any thrown value into a safe user-facing Discord message.
 */
export function formatUserError(error: unknown): string {
  if (error instanceof BotError) {
    return error.userMessage;
  }
  return 'Something went wrong while handling your request. Please try again in a moment.';
}
