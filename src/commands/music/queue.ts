import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildQueueMessage } from '../../embeds/index.js';

export const queueCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('queue')
    .setDescription('Display the current music queue with pagination.')
    .addIntegerOption((opt) =>
      opt.setName('page').setDescription('Page number to view').setMinValue(1).setRequired(false),
    ),
  category: 'queue',
  accessLevel: 'everyone',
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const page = interaction.options.getInteger('page') ?? 1;
    await interaction.reply(buildQueueMessage(player, page));
  },
};
