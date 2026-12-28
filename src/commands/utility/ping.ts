import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { getThemePalette } from '../../embeds/index.js';

export const pingCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('ping').setDescription('Check bot gateway and database latency.'),
  category: 'utility',
  accessLevel: 'everyone',
  bypassChannelRestriction: true,
  async execute(interaction, ctx) {
    const start = Date.now();
    await interaction.deferReply();
    const roundtrip = Date.now() - start;

    let dbLatency = 'Unavailable';
    try {
      const dbStart = Date.now();
      await ctx.db.prisma.$queryRaw`SELECT 1`;
      dbLatency = `${Date.now() - dbStart} ms`;
    } catch {
      dbLatency = 'Error';
    }

    const theme = interaction.inCachedGuild()
      ? (await ctx.db.guildSettings.getOrCreate(interaction.guildId)).playerTheme
      : 'midnight';

    const embed = new EmbedBuilder()
      .setColor(getThemePalette(theme).primary)
      .setTitle('🏓 Pong!')
      .addFields(
        { name: 'Gateway Ping', value: `\`${Math.max(0, ctx.client.ws.ping)} ms\``, inline: true },
        { name: 'API Roundtrip', value: `\`${roundtrip} ms\``, inline: true },
        { name: 'Database', value: `\`${dbLatency}\``, inline: true },
      );

    await interaction.editReply({ embeds: [embed] });
  },
};
