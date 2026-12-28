import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const stopCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('stop').setDescription('Stop playback and clear the queue.'),
  category: 'playback',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    await interaction.deferReply();
    await player.stop();
    await interaction.editReply({
      embeds: [buildInfoEmbed('Stopped playback and cleared the queue.', 'success', player.config.playerTheme)],
    });
  },
};
