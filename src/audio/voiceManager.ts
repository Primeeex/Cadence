import {
  entersState,
  joinVoiceChannel,
  VoiceConnectionStatus,
  type VoiceConnection,
  type DiscordGatewayAdapterCreator,
} from '@discordjs/voice';
import type { VoiceBasedChannel } from 'discord.js';
import type { AppLogger } from '../config/logger.js';
import { BotError, ErrorCode } from '../utils/errors.js';
import { assertBotVoicePermissions } from '../utils/permissions.js';

export interface ConnectVoiceOptions {
  channel: VoiceBasedChannel;
  logger: AppLogger;
  onDisconnectedPermanent: () => void;
  onReconnected?: () => void;
}

/**
 * Joins a Discord voice channel with reliable state handling and automatic reconnect
 * for transient WebSocket/network interruptions (compatible with DAVE E2EE via @snazzah/davey).
 */
export async function connectToVoiceChannel(options: ConnectVoiceOptions): Promise<VoiceConnection> {
  const { channel, logger, onDisconnectedPermanent, onReconnected } = options;

  assertBotVoicePermissions(channel);

  const connection = joinVoiceChannel({
    channelId: channel.id,
    guildId: channel.guild.id,
    adapterCreator: channel.guild.voiceAdapterCreator as unknown as DiscordGatewayAdapterCreator,
    selfDeaf: true,
    selfMute: false,
  });

  connection.on('error', (err) => {
    logger.warn({ err, guildId: channel.guild.id }, 'Voice connection error');
  });

  connection.on(VoiceConnectionStatus.Disconnected, async () => {
    try {
      await Promise.race([
        entersState(connection, VoiceConnectionStatus.Signalling, 5_000),
        entersState(connection, VoiceConnectionStatus.Connecting, 5_000),
      ]);
      // Reconnecting automatically (likely moved between voice channels)
      await entersState(connection, VoiceConnectionStatus.Ready, 15_000);
      logger.info({ guildId: channel.guild.id }, 'Voice connection re-established');
      onReconnected?.();
    } catch {
      logger.warn({ guildId: channel.guild.id }, 'Voice connection permanently disconnected');
      if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
        try {
          connection.destroy();
        } catch {
          // ignore
        }
      }
      onDisconnectedPermanent();
    }
  });

  try {
    await entersState(connection, VoiceConnectionStatus.Ready, 20_000);
    return connection;
  } catch (error) {
    if (connection.state.status !== VoiceConnectionStatus.Destroyed) {
      try {
        connection.destroy();
      } catch {
        // ignore
      }
    }
    throw new BotError(
      ErrorCode.VOICE_CONNECTION_FAILED,
      `Could not establish a voice connection to <#${channel.id}>. Please check permissions and try again.`,
      error,
    );
  }
}
