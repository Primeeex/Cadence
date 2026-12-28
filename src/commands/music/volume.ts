import { SlashCommandBuilder } from 'discord.js';
import { LIMITS } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const volumeCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('volume')
    .setDescription('View or adjust the playback volume (0-100).')
    .addIntegerOption((opt) =>
      opt
        .setName('level')
        .setDescription('Volume level from 0 to 100')
        .setMinValue(LIMITS.MIN_VOLUME)
        .setMaxValue(LIMITS.MAX_VOLUME)
        .setRequired(false),
    ),
  category: 'playback',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const level = interaction.options.getInteger('level');
    if (level === null) {
      await interaction.reply({
        embeds: [buildInfoEmbed(`Current volume is **${player.volume}%**.`, 'info', player.config.playerTheme)],
      });
      return;
    }
    const updated = player.setVolume(level);
    await interaction.reply({
      embeds: [buildInfoEmbed(`Set playback volume to **${updated}%**.`, 'success', player.config.playerTheme)],
    });
  },
};
