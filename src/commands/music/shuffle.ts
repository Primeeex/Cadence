import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const shuffleCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('shuffle')
    .setDescription('Shuffle upcoming tracks without interrupting the current song.'),
  category: 'queue',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    if (player.queue.size < 2) {
      await interaction.reply({
        embeds: [buildInfoEmbed('Add at least **2** upcoming tracks before shuffling.', 'info', player.config.playerTheme)],
      });
      return;
    }
    const count = player.shuffle();
    await interaction.reply({
      embeds: [buildInfoEmbed(`Shuffled **${count}** upcoming tracks.`, 'success', player.config.playerTheme)],
    });
  },
};
