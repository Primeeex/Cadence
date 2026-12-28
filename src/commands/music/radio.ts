import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed, buildRadioSelectMessage } from '../../embeds/index.js';

export const radioCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('radio')
    .setDescription('Stream continuous live internet radio stations.')
    .addStringOption((opt) =>
      opt.setName('search').setDescription('Optional genre or station name to search').setRequired(false).setMaxLength(100),
    ),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  cooldownMs: 3_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const query = interaction.options.getString('search')?.trim() ?? null;
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);

    await interaction.deferReply();
    const stations = query
      ? await ctx.radio.searchStations(query, 15)
      : [...ctx.radio.getFeaturedStations()];

    if (stations.length === 0) {
      await interaction.editReply({
        embeds: [buildInfoEmbed(`No live radio stations found matching **${query}**.`, 'warning', config.playerTheme)],
      });
      return;
    }

    await interaction.editReply(buildRadioSelectMessage(stations, query, config.playerTheme));
  },
};
