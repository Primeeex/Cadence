import { EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import type { RequesterInfo } from '../../types/music.js';
import { MusicQueue } from '../../music/queue.js';
import { buildInfoEmbed, getThemePalette } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';
import { formatDuration, truncate } from '../../utils/time.js';

export const playlistCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('playlist')
    .setDescription('Create, manage, and play your personal saved playlists.')
    .addSubcommand((sub) =>
      sub
        .setName('create')
        .setDescription('Create a new empty playlist.')
        .addStringOption((opt) => opt.setName('name').setDescription('Playlist name').setRequired(true).setMaxLength(40))
        .addStringOption((opt) => opt.setName('description').setDescription('Optional description').setMaxLength(120)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('add')
        .setDescription('Add a song, playlist URL, or the currently playing track to a playlist.')
        .addStringOption((opt) =>
          opt.setName('name').setDescription('Target playlist name').setRequired(true).setAutocomplete(true),
        )
        .addStringOption((opt) =>
          opt.setName('query').setDescription('Song/URL to add (omit to add the currently playing track)'),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('remove')
        .setDescription('Remove a track from a playlist by position.')
        .addStringOption((opt) =>
          opt.setName('name').setDescription('Playlist name').setRequired(true).setAutocomplete(true),
        )
        .addIntegerOption((opt) =>
          opt.setName('position').setDescription('1-based track position').setMinValue(1).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('view')
        .setDescription('View tracks inside one of your playlists.')
        .addStringOption((opt) =>
          opt.setName('name').setDescription('Playlist name').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('play')
        .setDescription('Queue and play all tracks from a saved playlist.')
        .addStringOption((opt) =>
          opt.setName('name').setDescription('Playlist name').setRequired(true).setAutocomplete(true),
        )
        .addBooleanOption((opt) =>
          opt.setName('shuffle').setDescription('Shuffle tracks before playing').setRequired(false),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete')
        .setDescription('Delete one of your saved playlists.')
        .addStringOption((opt) =>
          opt.setName('name').setDescription('Playlist name').setRequired(true).setAutocomplete(true),
        ),
    )
    .addSubcommand((sub) => sub.setName('list').setDescription('List all of your saved playlists.')),
  category: 'library',
  accessLevel: 'everyone',
  cooldownMs: 2_500,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const sub = interaction.options.getSubcommand();
    const config = await ctx.db.guildSettings.getOrCreate(interaction.guildId);
    const palette = getThemePalette(config.playerTheme);

    if (sub === 'list') {
      const lists = await ctx.db.playlists.listByUser(interaction.user.id);
      if (lists.length === 0) {
        await interaction.reply({
          embeds: [buildInfoEmbed('You have no saved playlists yet. Create one with `/playlist create`.', 'info', config.playerTheme)],
        });
        return;
      }
      const embed = new EmbedBuilder()
        .setColor(palette.primary)
        .setTitle('Your Saved Playlists')
        .setDescription(
          lists
            .map((p) => `• **\`${p.name}\`** — **${p.trackCount}** tracks${p.description ? ` — *${truncate(p.description, 60)}*` : ''}`)
            .join('\n'),
        );
      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (sub === 'create') {
      const name = interaction.options.getString('name', true);
      const description = interaction.options.getString('description') ?? undefined;
      const created = await ctx.db.playlists.create({
        userId: interaction.user.id,
        guildId: interaction.guildId,
        name,
        description,
      });
      await interaction.reply({
        embeds: [buildInfoEmbed(`Created playlist **\`${created.name}\`**. Add tracks with \`/playlist add\`.`, 'success', config.playerTheme)],
      });
      return;
    }

    if (sub === 'add') {
      const name = interaction.options.getString('name', true);
      const query = interaction.options.getString('query')?.trim();
      await interaction.deferReply();

      const requester: RequesterInfo = {
        id: interaction.user.id,
        tag: interaction.user.tag,
        displayName: interaction.member.displayName,
        avatarUrl: interaction.user.displayAvatarURL(),
      };

      let tracksToAdd;
      if (query) {
        const resolved = await ctx.resolver.resolve(query, requester, 100);
        tracksToAdd = resolved.tracks;
      } else {
        const current = ctx.music.get(interaction.guildId)?.queue.current;
        if (!current) {
          throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'Nothing is playing. Provide a `query` to add to your playlist.');
        }
        tracksToAdd = [current];
      }

      const { added, total, playlistName } = await ctx.db.playlists.addTracks(
        interaction.user.id,
        name,
        tracksToAdd.map((t) => ({
          title: t.title,
          artist: t.artist,
          url: t.url,
          source: t.source,
          durationMs: t.durationMs,
          artworkUrl: t.artworkUrl,
          isLive: t.isLive,
          isrc: t.isrc,
        })),
      );

      await interaction.editReply({
        embeds: [
          buildInfoEmbed(
            `Added **${added}** track${added === 1 ? '' : 's'} to **\`${playlistName}\`** (**${total}** total).`,
            'success',
            config.playerTheme,
          ),
        ],
      });
      return;
    }

    if (sub === 'remove') {
      const name = interaction.options.getString('name', true);
      const position = interaction.options.getInteger('position', true);
      const removed = await ctx.db.playlists.removeTrackAt(interaction.user.id, name, position);
      await interaction.reply({
        embeds: [
          buildInfoEmbed(
            `Removed **#${position}** (*${removed.title}*) from playlist **\`${name}\`**.`,
            'success',
            config.playerTheme,
          ),
        ],
      });
      return;
    }

    if (sub === 'view') {
      const name = interaction.options.getString('name', true);
      const playlist = await ctx.db.playlists.getWithTracks(interaction.user.id, name);
      if (!playlist) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, `Playlist **\`${name}\`** was not found.`);
      }
      const lines = playlist.tracks
        .slice(0, 25)
        .map(
          (t) =>
            `\`${t.position}.\` [${truncate(t.title, 58)}](${t.url}) — *${truncate(t.artist, 30)}* • \`${formatDuration(t.durationMs, t.isLive)}\``,
        );
      const embed = new EmbedBuilder()
        .setColor(palette.primary)
        .setTitle(`Playlist: ${playlist.name}`)
        .setDescription(
          playlist.tracks.length === 0
            ? 'This playlist is empty. Add tracks using `/playlist add`.'
            : `${playlist.description ? `*${playlist.description}*\n\n` : ''}${lines.join('\n')}${playlist.tracks.length > 25 ? `\n\n…and **${playlist.tracks.length - 25}** more tracks.` : ''}`,
        )
        .setFooter({ text: `${playlist.trackCount} tracks` });
      await interaction.reply({ embeds: [embed] });
      return;
    }

    if (sub === 'play') {
      const name = interaction.options.getString('name', true);
      const shuffle = interaction.options.getBoolean('shuffle') ?? false;
      const voiceChannel = interaction.member.voice.channel;
      if (!voiceChannel) {
        throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel first to play a playlist.');
      }

      await interaction.deferReply();
      const playlist = await ctx.db.playlists.getWithTracks(interaction.user.id, name);
      if (!playlist || playlist.tracks.length === 0) {
        throw new BotError(ErrorCode.EMPTY_RESULTS, `Playlist **\`${name}\`** was not found or is empty.`);
      }

      const requester: RequesterInfo = {
        id: interaction.user.id,
        tag: interaction.user.tag,
        displayName: interaction.member.displayName,
        avatarUrl: interaction.user.displayAvatarURL(),
      };

      const hydrated = MusicQueue.hydrateTracks(
        playlist.tracks.map((t) => ({
          title: t.title,
          artist: t.artist,
          url: t.url,
          source: t.source,
          durationMs: t.durationMs,
          artworkUrl: t.artworkUrl ?? undefined,
          isLive: t.isLive,
          isrc: t.isrc ?? undefined,
          searchQuery: t.source === 'spotify' ? `${t.artist} - ${t.title} audio` : undefined,
        })),
        requester,
      );

      if (shuffle) {
        for (let i = hydrated.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = hydrated[i]!;
          hydrated[i] = hydrated[j]!;
          hydrated[j] = tmp;
        }
      }

      const player = await ctx.music.getOrCreate(interaction.guildId);
      if (interaction.channel?.isSendable()) {
        player.setTextChannel(interaction.channel);
      }
      await player.connect(voiceChannel);

      const wasIdle = !player.queue.current;
      const { added, skipped } = player.queue.addMany(hydrated);
      if (wasIdle && added > 0) {
        await player.playTrack();
      }

      await interaction.editReply({
        embeds: [
          buildInfoEmbed(
            `Queued **${added}** tracks from playlist **\`${playlist.name}\`**${shuffle ? ' (shuffled)' : ''}${skipped > 0 ? ` (*${skipped} skipped due to queue limit*)` : ''}.`,
            'success',
            player.config.playerTheme,
          ),
        ],
      });
      return;
    }

    if (sub === 'delete') {
      const name = interaction.options.getString('name', true);
      const deleted = await ctx.db.playlists.delete(interaction.user.id, name);
      await interaction.reply({
        embeds: [
          buildInfoEmbed(
            deleted ? `Deleted playlist **\`${name}\`**.` : `Playlist **\`${name}\`** was not found.`,
            deleted ? 'success' : 'warning',
            config.playerTheme,
          ),
        ],
      });
    }
  },
  async autocomplete(interaction, ctx) {
    const focused = interaction.options.getFocused().toLowerCase();
    const lists = await ctx.db.playlists.listByUser(interaction.user.id);
    await interaction.respond(
      lists
        .filter((p) => p.name.includes(focused))
        .slice(0, 25)
        .map((p) => ({ name: `${p.name} (${p.trackCount} tracks)`, value: p.name })),
    );
  },
};
