import { ActivityType, Events } from 'discord.js';
import type { BotContext } from '../types/commands.js';

export function registerReadyEvent(ctx: BotContext): void {
  ctx.client.once(Events.ClientReady, async (readyClient) => {
    ctx.logger.info(
      {
        tag: readyClient.user.tag,
        guilds: readyClient.guilds.cache.size,
        commands: ctx.commands.length,
        spotifyConfigured: ctx.resolver.spotifyEnabled,
      },
      'Cadence Discord Music Bot is ready',
    );

    readyClient.user.setPresence({
      status: 'online',
      activities: [{ name: '/play | Cadence', type: ActivityType.Listening }],
    });

    // Restore 24/7 voice connections saved in PostgreSQL
    try {
      const guilds247 = await ctx.db.guildSettings.getAll247Guilds();
      for (const config of guilds247) {
        if (!config.mode247ChannelId) continue;
        const guild = readyClient.guilds.cache.get(config.guildId);
        if (!guild) continue;
        const channel = guild.channels.cache.get(config.mode247ChannelId);
        if (!channel || !channel.isVoiceBased()) continue;

        try {
          const player = await ctx.music.getOrCreate(config.guildId);
          player.setMode247(true);
          if (config.mode247TextChannelId) {
            const text = guild.channels.cache.get(config.mode247TextChannelId);
            if (text && text.isSendable()) player.setTextChannel(text);
          }
          await player.connect(channel);
          ctx.logger.info({ guildId: config.guildId, channelId: channel.id }, 'Restored 24/7 voice connection');
        } catch (err) {
          ctx.logger.warn({ err, guildId: config.guildId }, 'Could not restore 24/7 voice connection');
        }
      }
    } catch (err) {
      ctx.logger.warn({ err }, 'Failed to query 24/7 guilds on startup');
    }
  });
}
