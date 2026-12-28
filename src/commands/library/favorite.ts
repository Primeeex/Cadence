import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const favoriteCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('favorite')
    .setDescription('Save the currently playing track to your personal favorites.'),
  category: 'library',
  accessLevel: 'everyone',
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const current = player.queue.current;
    if (!current) {
      throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'No track is currently playing.');
    }

    const { alreadyExisted } = await ctx.db.favorites.add({
      userId: interaction.user.id,
      title: current.title,
      artist: current.artist,
      url: current.url,
      source: current.source,
      durationMs: current.durationMs,
      artworkUrl: current.artworkUrl,
      isLive: current.isLive,
      isrc: current.isrc,
    });

    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          alreadyExisted
            ? `**[${current.title}](${current.url})** is already in your favorites.`
            : `Saved **[${current.title}](${current.url})** to your favorites!`,
          alreadyExisted ? 'info' : 'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
