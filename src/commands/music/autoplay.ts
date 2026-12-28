import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const autoplayCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('autoplay')
    .setDescription('Toggle automatic similar-song discovery when the queue ends.')
    .addBooleanOption((opt) =>
      opt.setName('enabled').setDescription('Turn autoplay on or off (omit to toggle)').setRequired(false),
    ),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = await ctx.music.getOrCreate(interaction.guildId);
    const requested = interaction.options.getBoolean('enabled');
    const next = player.setAutoplay(requested ?? !player.autoplay);
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          `Autoplay is now **${next ? 'enabled' : 'disabled'}**.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
