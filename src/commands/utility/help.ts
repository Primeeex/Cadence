import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildHelpMessage } from '../../embeds/index.js';

export const helpCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('help').setDescription('Browse all Cadence music commands interactively.'),
  category: 'utility',
  accessLevel: 'everyone',
  bypassChannelRestriction: true,
  async execute(interaction, ctx) {
    const theme = interaction.inCachedGuild()
      ? (await ctx.db.guildSettings.getOrCreate(interaction.guildId)).playerTheme
      : 'midnight';
    await interaction.reply(
      buildHelpMessage(ctx.commands, 'all', theme, ctx.env.BOT_REPOSITORY_URL),
    );
  },
};
