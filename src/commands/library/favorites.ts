import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import type { RequesterInfo } from '../../types/music.js';
import { MusicQueue } from '../../music/queue.js';
import { buildFavoritesMessage, buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const favoritesCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('favorites')
    .setDescription('Manage and play your saved favorite tracks.')
    .addSubcommand((sub) =>
      sub
        .setName('list')
        .setDescription('View your favorite tracks.')
        .addIntegerOption((opt) => opt.setName('page').setDescription('Page number').setMinValue(1)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('play')
        .setDescription('Queue a specific favorite or all of your favorites.')
        .addIntegerOption((opt) =>
          opt.setName('position').setDescription('Favorite number (omit to play all)').setMinValue(1),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove a track from your favorites by number.')
        .addIntegerOption((opt) => opt.setName('position').setDescription('Favorite number').setMinValue(1).setRequired(true)),
    )
    .addSubcommand((sub) => sub.setName('clear').setDescription('Remove all of your favorite tracks.')),
  category: 'library',
  accessLevel: 'everyone',
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const sub = interaction.options.getSubcommand();
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);

    if (sub === 'list') {
      const page = interaction.options.getInteger('page') ?? 1;
      const items = await ctx.db.favorites.list(interaction.user.id);
      await interaction.reply(buildFavoritesMessage(items, page, config.playerTheme));
      return;
    }

    if (sub === 'remove') {
      const position = interaction.options.getInteger('position', true);
      const removed = await ctx.db.favorites.removeByIndex(interaction.user.id, position);
      await interaction.reply({
        embeds: [buildInfoEmbed(`Removed **[${removed.title}](${removed.url})** from your favorites.`, 'success', config.playerTheme)],
      });
      return;
    }

    if (sub === 'clear') {
      const count = await ctx.db.favorites.clear(interaction.user.id);
      await interaction.reply({
        embeds: [buildInfoEmbed(`Cleared **${count}** tracks from your favorites.`, 'success', config.playerTheme)],
      });
      return;
    }

    if (sub === 'play') {
      const voiceChannel = interaction.member.voice.channel;
      if (!voiceChannel) {
        throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel first to play your favorites.');
      }

      const items = await ctx.db.favorites.list(interaction.user.id);
      if (items.length === 0) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, 'You have no saved favorites yet. Use `/favorite` first.');
      }

      const position = interaction.options.getInteger('position');
      const selected = position ? [items[position - 1]].filter((x): x is NonNullable<typeof x> => Boolean(x)) : items;
      if (selected.length === 0) {
        throw new BotError(ErrorCode.INVALID_ARGUMENT, `Invalid favorite number **${position}**.`);
      }

      await interaction.deferReply();
      const requester: RequesterInfo = {
        id: interaction.user.id,
        tag: interaction.user.tag,
        displayName: interaction.member.displayName,
        avatarUrl: interaction.user.displayAvatarURL(),
      };

      const hydrated = MusicQueue.hydrateTracks(
        selected.map((f) => ({
          title: f.title,
          artist: f.artist,
          url: f.url,
          source: f.source,
          durationMs: f.durationMs,
          artworkUrl: f.artworkUrl ?? undefined,
          isLive: f.isLive,
          isrc: f.isrc ?? undefined,
          searchQuery: f.source === 'spotify' ? `${f.artist} - ${f.title} audio` : undefined,
        })),
        requester,
      );

      const player = await ctx.music.getOrCreate(interaction.guildId);
      if (interaction.channel?.isSendable()) {
        player.setTextChannel(interaction.channel);
      }
      await player.connect(voiceChannel);

      const wasIdle = !player.queue.current;
      const { added } = player.queue.addMany(hydrated);
      if (wasIdle && added > 0) {
        await player.playTrack();
      }

      await interaction.editReply({
        embeds: [
          buildInfoEmbed(
            `Queued **${added}** track${added === 1 ? '' : 's'} from your favorites.`,
            'success',
            player.config.playerTheme,
          ),
        ],
      });
    }
  },
};
