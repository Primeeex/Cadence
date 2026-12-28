import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const moveCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('move')
    .setDescription('Move a track from one queue position to another.')
    .addIntegerOption((opt) =>
      opt.setName('from').setDescription('Current 1-based queue position').setMinValue(1).setRequired(true),
    )
    .addIntegerOption((opt) =>
      opt.setName('to').setDescription('Target 1-based queue position').setMinValue(1).setRequired(true),
    ),
  category: 'queue',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const from = interaction.options.getInteger('from', true);
    const to = interaction.options.getInteger('to', true);
    const moved = player.queue.move(from, to);
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          `Moved **[${moved.title}](${moved.url})** from **#${from}** to **#${to}**.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
