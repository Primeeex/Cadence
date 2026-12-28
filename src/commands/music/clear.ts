import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const clearCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('clear')
    .setDescription('Clear all upcoming tracks while keeping the current song playing.'),
  category: 'queue',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const removed = player.queue.clearUpcoming();
    await interaction.reply({
      embeds: [buildInfoEmbed(`Cleared **${removed}** upcoming tracks from the queue.`, 'success', player.config.playerTheme)],
    });
  },
};
