import pino, { type Logger } from 'pino';

export function createLogger(level: string = 'info', nodeEnv: string = 'production'): Logger {
  const isDev = nodeEnv === 'development';
  return pino({
    name: 'cadence',
    level,
    redact: {
      paths: [
        'DISCORD_TOKEN',
        'SPOTIFY_CLIENT_SECRET',
        'YOUTUBE_API_KEY',
        'GENIUS_API_KEY',
        'DATABASE_URL',
        '*.token',
        '*.authorization',
        '*.password',
      ],
      censor: '[REDACTED]',
    },
    transport: isDev
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
  });
}

export type AppLogger = Logger;
