import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const removeCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('remove')
    .setDescription('Remove a specific track from the upcoming queue.')
    .addIntegerOption((opt) =>
      opt.setName('position').setDescription('1-based queue position to remove').setMinValue(1).setRequired(true),
    ),
  category: 'queue',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const position = interaction.options.getInteger('position', true);
    const removed = player.queue.remove(position);
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          `Removed **#${position}** — **[${removed.title}](${removed.url})**.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
