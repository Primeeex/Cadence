import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed, buildLyricsMessage } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const lyricsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('lyrics')
    .setDescription('Fetch lyrics for the currently playing track or a custom search query.')
    .addStringOption((opt) =>
      opt.setName('query').setDescription('Song title and optional artist (defaults to current track)').setRequired(false),
    ),
  category: 'playback',
  accessLevel: 'everyone',
  cooldownMs: 4_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);
    const customQuery = interaction.options.getString('query')?.trim();
    const player = ctx.music.get(interaction.guildId);
    const current = player?.queue.current;

    let title = '';
    let artist = '';

    if (customQuery) {
      const dashIdx = customQuery.indexOf(' - ');
      if (dashIdx > 0) {
        artist = customQuery.slice(0, dashIdx).trim();
        title = customQuery.slice(dashIdx + 3).trim();
      } else {
        title = customQuery;
      }
    } else if (current) {
      title = current.title;
      artist = current.artist;
    } else {
      throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'Nothing is playing. Pass a `query` option to search lyrics.');
    }

    await interaction.deferReply();
    const result = await ctx.lyrics.findLyrics(title, artist);
    if (!result) {
      await interaction.editReply({
        embeds: [buildInfoEmbed(`No lyrics found for **${title}**${artist ? ` by *${artist}*` : ''}.`, 'warning', config.playerTheme)],
      });
      return;
    }

    await interaction.editReply(buildLyricsMessage(result, 1, config.playerTheme));
  },
};
