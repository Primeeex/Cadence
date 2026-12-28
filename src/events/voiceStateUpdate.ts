import { Events } from 'discord.js';
import type { BotContext } from '../types/commands.js';

export function registerVoiceStateEvent(ctx: BotContext): void {
  ctx.client.on(Events.VoiceStateUpdate, (oldState, newState) => {
    const guild = newState.guild ?? oldState.guild;
    const botId = ctx.client.user?.id;
    if (!guild || !botId) return;

    const player = ctx.music.get(guild.id);
    if (!player) return;

    // Bot itself was moved or disconnected by an admin/moderator
    if (newState.id === botId || oldState.id === botId) {
      if (!newState.channelId) {
        ctx.logger.info({ guildId: guild.id }, 'Bot disconnected from voice channel');
        player.destroy();
        return;
      }
      if (newState.channelId !== player.voiceChannelId) {
        player.voiceChannelId = newState.channelId;
      }
      // Handle server mute/unmute gracefully by checking member state
      return;
    }

    // Ignore non-empty / unrelated voice channels
    if (!player.voiceChannelId) return;
    const channel = guild.channels.cache.get(player.voiceChannelId);
    if (!channel || !channel.isVoiceBased()) return;

    const humanMembers = channel.members.filter((m) => !m.user.bot).size;
    if (humanMembers === 0) {
      if (!player.mode247) {
        player.scheduleIdleLeave();
      }
    } else {
      player.cancelIdleTimer();
    }
  });
}
