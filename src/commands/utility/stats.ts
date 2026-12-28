import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { getThemePalette } from '../../embeds/index.js';
import { formatUptime } from '../../utils/time.js';

export const statsCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('stats').setDescription('Display runtime statistics for Cadence.'),
  category: 'utility',
  accessLevel: 'everyone',
  bypassChannelRestriction: true,
  async execute(interaction, ctx) {
    const theme = interaction.inCachedGuild()
      ? (await ctx.db.guildSettings.getOrCreate(interaction.guildId)).playerTheme
      : 'midnight';

    const musicStats = ctx.music.getStats();
    const memMb = (process.memoryUsage().rss / 1024 / 1024).toFixed(1);
    const totalPlays = await ctx.db.history.countAll().catch(() => 0);

    const embed = new EmbedBuilder()
      .setColor(getThemePalette(theme).primary)
      .setTitle('📊 Cadence Statistics')
      .addFields(
        { name: 'Servers', value: `${ctx.client.guilds.cache.size}`, inline: true },
        { name: 'Active Players', value: `${musicStats.activePlayers} (${musicStats.playingPlayers} playing)`, inline: true },
        { name: 'Queued Tracks', value: `${musicStats.totalQueuedTracks}`, inline: true },
        { name: 'Total Plays Logged', value: `${totalPlays}`, inline: true },
        { name: 'Uptime', value: formatUptime(Date.now() - ctx.startedAt), inline: true },
        { name: 'Memory (RSS)', value: `${memMb} MB`, inline: true },
        { name: 'Spotify Metadata', value: ctx.resolver.spotifyEnabled ? 'Configured' : 'Not set', inline: true },
        { name: 'Node.js', value: process.version, inline: true },
        { name: 'Repository', value: `[GitHub](${ctx.env.BOT_REPOSITORY_URL})`, inline: true },
      )
      .setFooter({ text: 'Open source • github.com/Primeeex/cadence' });

    await interaction.reply({ embeds: [embed] });
  },
};
