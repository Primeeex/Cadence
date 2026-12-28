import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const leaveCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('leave').setDescription('Disconnect the bot from the voice channel.'),
  category: 'playback',
  accessLevel: 'dj',
  requiresVoice: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);
    const removed = ctx.music.destroy(interaction.guildId);
    if (!removed) {
      await interaction.reply({
        embeds: [buildInfoEmbed('I am not connected to a voice channel.', 'info', config.playerTheme)],
      });
      return;
    }
    await interaction.reply({
      embeds: [buildInfoEmbed('Disconnected from the voice channel and cleared the session.', 'success', config.playerTheme)],
    });
  },
};
