import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { LIMITS } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import type { AudioSource, RequesterInfo } from '../../types/music.js';
import { buildInfoEmbed, buildSearchMessage } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const searchCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('search')
    .setDescription('Search for songs and pick a result from an interactive menu.')
    .addStringOption((opt) =>
      opt.setName('query').setDescription('Song title, artist, or keywords').setRequired(true).setMaxLength(200),
    )
    .addStringOption((opt) =>
      opt
        .setName('source')
        .setDescription('Music source to search')
        .setRequired(false)
        .addChoices(
          { name: 'YouTube', value: 'youtube' },
          { name: 'YouTube Music', value: 'youtube_music' },
          { name: 'SoundCloud', value: 'soundcloud' },
        ),
    ),
  category: 'playback',
  accessLevel: 'everyone',
  cooldownMs: 3_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const query = interaction.options.getString('query', true);
    const source = (interaction.options.getString('source') as AudioSource | null) ?? undefined;
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);

    await interaction.deferReply();

    const requester: RequesterInfo = {
      id: interaction.user.id,
      tag: interaction.user.tag,
      displayName: interaction.member.displayName,
      avatarUrl: interaction.user.displayAvatarURL(),
    };

    const tracks = await ctx.resolver.search(query, requester, LIMITS.MAX_SEARCH_RESULTS, source);
    if (tracks.length === 0) {
      throw new BotError(ErrorCode.EMPTY_RESULTS, `No results found for **${query}**.`);
    }

    const cacheKey = crypto.randomBytes(8).toString('hex');
    ctx.searchCache.set(cacheKey, {
      userId: interaction.user.id,
      guildId: interaction.guildId,
      query,
      tracks,
      createdAt: Date.now(),
    });

    // Clean expired search cache entries opportunistically
    const cutoff = Date.now() - LIMITS.SEARCH_CACHE_TTL_MS;
    for (const [key, entry] of ctx.searchCache.entries()) {
      if (entry.createdAt < cutoff) ctx.searchCache.delete(key);
    }

    const payload = buildSearchMessage(query, tracks, cacheKey, config.playerTheme);
    if (tracks.length === 0) {
      await interaction.editReply({ embeds: [buildInfoEmbed('No results found.', 'warning', config.playerTheme)] });
      return;
    }
    await interaction.editReply(payload);
  },
};
