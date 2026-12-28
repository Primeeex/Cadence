import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildHistoryMessage } from '../../embeds/index.js';

export const historyCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('history')
    .setDescription('View recently played tracks in this server.')
    .addIntegerOption((opt) => opt.setName('page').setDescription('Page number').setMinValue(1)),
  category: 'library',
  accessLevel: 'everyone',
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const page = interaction.options.getInteger('page') ?? 1;
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);
    const items = await ctx.db.history.listByGuild(interaction.guildId, 100);
    await interaction.reply(buildHistoryMessage(items, page, config.playerTheme));
  },
};
