import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import type { RequesterInfo } from '../../types/music.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { formatDuration, calcTotalDuration } from '../../utils/time.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const playCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('play')
    .setDescription('Play a song, album, playlist, or direct audio stream URL.')
    .addStringOption((opt) =>
      opt
        .setName('query')
        .setDescription('Song title, artist, YouTube/YT Music/Spotify/SoundCloud link, or direct audio URL')
        .setRequired(true)
        .setMaxLength(500),
    )
    .addBooleanOption((opt) =>
      opt
        .setName('next')
        .setDescription('Insert right after the currently playing track instead of the end of the queue')
        .setRequired(false),
    ),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  cooldownMs: 2_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const query = interaction.options.getString('query', true);
    const playNext = interaction.options.getBoolean('next') ?? false;
    const voiceChannel = interaction.member.voice.channel;
    if (!voiceChannel) {
      throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel first.');
    }

    await interaction.deferReply();

    const requester: RequesterInfo = {
      id: interaction.user.id,
      tag: interaction.user.tag,
      displayName: interaction.member.displayName,
      avatarUrl: interaction.user.displayAvatarURL(),
    };

    const player = await ctx.music.getOrCreate(interaction.guildId);
    if (interaction.channel?.isSendable()) {
      player.setTextChannel(interaction.channel);
    }

    const result = await ctx.resolver.resolve(query, requester, player.config.maxQueueSize);
    await player.connect(voiceChannel);

    const wasIdle = !player.queue.current;
    const { added, skipped } = player.queue.addMany(result.tracks, playNext);

    if (wasIdle && added > 0) {
      await player.playTrack();
    }

    const noticeSuffix = result.notice ? `\n\n*ℹ️ ${result.notice}*` : '';
    const skippedSuffix =
      skipped > 0 ? `\n*Skipped **${skipped}** tracks because the queue limit was reached.*` : '';

    if (result.kind === 'playlist' || result.kind === 'album') {
      const meta = result.playlist;
      const { totalMs, hasUnknown } = calcTotalDuration(result.tracks.slice(0, added));
      const embed = buildInfoEmbed(
        `Added **${added}** tracks from **${meta?.name ?? 'Playlist'}**${meta?.author ? ` by *${meta.author}*` : ''} (` +
          `\`${formatDuration(totalMs)}${hasUnknown ? '+' : ''}\`) to the queue.${skippedSuffix}${noticeSuffix}`,
        'success',
        player.config.playerTheme,
        meta?.name ? `Queued ${result.kind === 'album' ? 'Album' : 'Playlist'}` : undefined,
      );
      if (meta?.artworkUrl) embed.setThumbnail(meta.artworkUrl);
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    const first = result.tracks[0]!;
    const embed = buildInfoEmbed(
      wasIdle
        ? `Started playing **[${first.title}](${first.url})** by *${first.artist}* (\`${formatDuration(first.durationMs, first.isLive)}\`).${noticeSuffix}`
        : `Added **[${first.title}](${first.url})** by *${first.artist}* (\`${formatDuration(first.durationMs, first.isLive)}\`) ${playNext ? 'up next' : `at position **#${player.queue.size}**`}.${noticeSuffix}`,
      'success',
      player.config.playerTheme,
    );
    if (first.artworkUrl) embed.setThumbnail(first.artworkUrl);
    await interaction.editReply({ embeds: [embed] });
  },
};
