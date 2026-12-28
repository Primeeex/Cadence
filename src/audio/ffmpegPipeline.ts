import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import { createAudioResource, StreamType, type AudioResource } from '@discordjs/voice';
import type { AppLogger } from '../config/logger.js';
import type { StreamInfo } from '../types/music.js';
import { BotError, ErrorCode } from '../utils/errors.js';

export interface AudioResourceHandle {
  resource: AudioResource<unknown>;
  kill: () => void;
  ffmpegProcess: ChildProcessByStdio<null, Readable, Readable>;
}

/**
 * Spawns FFmpeg safely (`shell: false`) to decode any supported audio URL/stream into
 * 48kHz stereo signed 16-bit PCM (`s16le`) so `@discordjs/voice` can apply real-time
 * inline volume adjustment and smooth seeking (`-ss`) without shelling out.
 */
export function createFfmpegAudioResource(params: {
  stream: StreamInfo;
  ffmpegPath: string;
  seekMs?: number;
  volumePercent: number;
  logger: AppLogger;
  onStderrError?: (stderr: string) => void;
}): AudioResourceHandle {
  const { stream, ffmpegPath, seekMs = 0, volumePercent, logger, onStderrError } = params;

  if (!/^https?:\/\//i.test(stream.url)) {
    throw new BotError(ErrorCode.INVALID_URL, 'Audio stream URL must use http:// or https://.');
  }

  const args: string[] = [
    '-hide_banner',
    '-loglevel',
    'warning',
    '-nostdin',
  ];

  // Reconnect flags for remote HTTP/Icecast/HLS streams
  args.push(
    '-reconnect',
    '1',
    '-reconnect_streamed',
    '1',
    '-reconnect_delay_max',
    '5',
  );

  // Add custom HTTP headers safely via -headers
  if (stream.headers && Object.keys(stream.headers).length > 0) {
    const headerLines = Object.entries(stream.headers)
      .filter(([k, v]) => !/[\r\n]/.test(k) && !/[\r\n]/.test(v))
      .map(([k, v]) => `${k}: ${v}\r\n`)
      .join('');
    if (headerLines) {
      args.push('-headers', headerLines);
    }
  }

  // Input-side seek is fast and accurate enough for streaming URLs
  if (!stream.isLive && seekMs > 0) {
    args.push('-ss', (seekMs / 1000).toFixed(3));
  }

  if (stream.inputFormat) {
    args.push('-f', stream.inputFormat);
  }

  args.push(
    '-i',
    stream.url,
    '-vn', // drop video
    '-acodec',
    'pcm_s16le',
    '-f',
    's16le',
    '-ar',
    '48000',
    '-ac',
    '2',
    'pipe:1',
  );

  let ffmpegProcess: ChildProcessByStdio<null, Readable, Readable>;
  try {
    ffmpegProcess = spawn(ffmpegPath, args, {
      shell: false,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
  } catch (error) {
    throw new BotError(
      ErrorCode.PROVIDER_NOT_CONFIGURED,
      'FFmpeg could not be started on the host server.',
      error,
    );
  }

  let killed = false;
  let stderrBuffer = '';

  ffmpegProcess.stderr.on('data', (chunk: Buffer) => {
    const text = chunk.toString('utf8');
    if (stderrBuffer.length < 4000) {
      stderrBuffer += text;
    }
  });

  ffmpegProcess.on('error', (err) => {
    logger.error({ err, ffmpegPath }, 'FFmpeg process error');
    onStderrError?.(err.message);
  });

  ffmpegProcess.on('close', (code) => {
    if (!killed && code !== 0 && code !== null) {
      logger.warn({ code, stderr: stderrBuffer.trim().slice(0, 500) }, 'FFmpeg exited abnormally');
      onStderrError?.(stderrBuffer.trim());
    }
  });

  const kill = () => {
    if (killed) return;
    killed = true;
    try {
      if (!ffmpegProcess.killed) {
        ffmpegProcess.kill('SIGKILL');
      }
    } catch {
      // ignore if already exited
    }
    try {
      ffmpegProcess.stdout.destroy();
      ffmpegProcess.stderr.destroy();
    } catch {
      // ignore
    }
  };

  const resource = createAudioResource(ffmpegProcess.stdout, {
    inputType: StreamType.Raw,
    inlineVolume: true,
  });

  const clampedVolume = Math.max(0, Math.min(100, volumePercent)) / 100;
  resource.volume?.setVolume(clampedVolume);

  return { resource, kill, ffmpegProcess };
}
