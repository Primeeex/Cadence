import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { EMOJIS } from '../config/constants.js';
import type { GuildPlayer } from '../music/guildPlayer.js';
import { makeButtonId, makeSelectId } from '../interactions/customIds.js';
import { buildProgressBar, formatDuration, truncate } from '../utils/time.js';
import { getThemePalette } from './theme.js';
import type { AudioSource, LoopState } from '../types/music.js';

export function formatSourceLabel(source: AudioSource, resolvedSource?: AudioSource): string {
  const map: Record<AudioSource, string> = {
    youtube: 'YouTube',
    youtube_music: 'YouTube Music',
    spotify: resolvedSource ? `Spotify → ${formatSourceLabel(resolvedSource)}` : 'Spotify (Metadata)',
    soundcloud: 'SoundCloud',
    direct: 'Direct Stream',
    radio: 'Internet Radio',
  };
  return map[source];
}

export function formatLoopLabel(loop: LoopState): string {
  switch (loop.mode) {
    case 'track':
      return `${EMOJIS.repeatOne} Track`;
    case 'queue':
      return `${EMOJIS.repeat} Queue`;
    case 'count':
      return `${EMOJIS.repeatOne} Count (${loop.remainingCount}/${loop.initialCount})`;
    case 'off':
    default:
      return 'Off';
  }
}

export function buildPlayerEmbed(player: GuildPlayer): EmbedBuilder {
  const palette = getThemePalette(player.config.playerTheme);
  const track = player.queue.current;

  if (!track) {
    return new EmbedBuilder()
      .setColor(palette.secondary)
      .setTitle(`${EMOJIS.music} Nothing Playing`)
      .setDescription(
        'Queue is currently empty. Use `/play <song or link>` or `/radio` to start listening.',
      )
      .addFields(
        { name: 'Volume', value: `${player.volume}%`, inline: true },
        { name: 'Repeat', value: formatLoopLabel(player.queue.loop), inline: true },
        { name: 'Autoplay', value: player.autoplay ? 'On' : 'Off', inline: true },
      );
  }

  const posMs = player.currentPositionMs;
  const bar = buildProgressBar(posMs, track.durationMs, 16, track.isLive);
  const timeText = track.isLive
    ? `${EMOJIS.live} LIVE`
    : `\`${formatDuration(posMs)}\` ${bar} \`${formatDuration(track.durationMs)}\``;

  const statusLabel =
    player.status === 'paused'
      ? `${EMOJIS.pause} Paused`
      : player.status === 'loading'
        ? `${EMOJIS.sparkle} Loading…`
        : `${EMOJIS.play} Now Playing`;

  const volumeEmoji = player.volume === 0 ? EMOJIS.mute : EMOJIS.volume;

  const embed = new EmbedBuilder()
    .setColor(player.status === 'paused' ? palette.warning : palette.primary)
    .setAuthor({
      name: `${statusLabel} • ${formatSourceLabel(track.source, track.resolvedSource)}`,
    })
    .setTitle(truncate(track.title, 250))
    .setURL(track.url)
    .setDescription(`**${truncate(track.artist, 120)}**\n\n${timeText}`)
    .addFields(
      {
        name: 'Requested by',
        value: track.isAutoplay ? 'Autoplay' : `<@${track.requester.id}>`,
        inline: true,
      },
      { name: 'Duration', value: formatDuration(track.durationMs, track.isLive), inline: true },
      { name: `${volumeEmoji} Volume`, value: `${player.volume}%`, inline: true },
      { name: 'Repeat', value: formatLoopLabel(player.queue.loop), inline: true },
      { name: 'Shuffle', value: player.queue.shuffled ? 'On' : 'Off', inline: true },
      { name: 'Queue', value: `${player.queue.size} upcoming`, inline: true },
    )
    .setFooter({
      text: [
        player.autoplay ? 'Autoplay: ON' : 'Autoplay: OFF',
        player.mode247 ? '24/7: ON' : null,
      ]
        .filter(Boolean)
        .join(' • '),
    })
    .setTimestamp();

  if (track.artworkUrl) {
    embed.setThumbnail(track.artworkUrl);
  }

  return embed;
}

export function buildPlayerComponents(
  player: GuildPlayer,
): ActionRowBuilder<ButtonBuilder | StringSelectMenuBuilder>[] {
  const hasTrack = Boolean(player.queue.current);
  const isPaused = player.status === 'paused';

  const row1 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(makeButtonId('prev'))
      .setEmoji(EMOJIS.previous)
      .setLabel('Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!hasTrack && player.queue.history.length === 0),
    new ButtonBuilder()
      .setCustomId(makeButtonId('pause'))
      .setEmoji(EMOJIS.pause)
      .setLabel('Pause')
      .setStyle(isPaused ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(!hasTrack || isPaused),
    new ButtonBuilder()
      .setCustomId(makeButtonId('resume'))
      .setEmoji(EMOJIS.play)
      .setLabel('Resume')
      .setStyle(isPaused ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(!hasTrack || !isPaused),
    new ButtonBuilder()
      .setCustomId(makeButtonId('skip'))
      .setEmoji(EMOJIS.skip)
      .setLabel('Skip')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(!hasTrack),
    new ButtonBuilder()
      .setCustomId(makeButtonId('stop'))
      .setEmoji(EMOJIS.stop)
      .setLabel('Stop')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!hasTrack && player.queue.size === 0),
  );

  const row2 = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(makeButtonId('shuffle'))
      .setEmoji(EMOJIS.shuffle)
      .setLabel('Shuffle')
      .setStyle(player.queue.shuffled ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(player.queue.size < 2),
    new ButtonBuilder()
      .setCustomId(makeButtonId('loop'))
      .setEmoji(player.queue.loop.mode === 'track' ? EMOJIS.repeatOne : EMOJIS.repeat)
      .setLabel(`Repeat: ${player.queue.loop.mode.toUpperCase()}`)
      .setStyle(player.queue.loop.mode === 'off' ? ButtonStyle.Secondary : ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(makeButtonId('queue'))
      .setEmoji(EMOJIS.queue)
      .setLabel(`Queue (${player.queue.size})`)
      .setStyle(ButtonStyle.Secondary),
  );

  const repeatSelect = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(makeSelectId('loop'))
      .setPlaceholder('Select repeat mode…')
      .addOptions(
        new StringSelectMenuOptionBuilder()
          .setLabel('Repeat Off')
          .setValue('off')
          .setDescription('Play each track once')
          .setDefault(player.queue.loop.mode === 'off'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Repeat Track')
          .setValue('track')
          .setDescription('Loop the currently playing song')
          .setEmoji(EMOJIS.repeatOne)
          .setDefault(player.queue.loop.mode === 'track'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Repeat Queue')
          .setValue('queue')
          .setDescription('Loop the entire upcoming queue')
          .setEmoji(EMOJIS.repeat)
          .setDefault(player.queue.loop.mode === 'queue'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Repeat Track ×3')
          .setValue('count:3')
          .setDescription('Replay the current song 3 extra times')
          .setDefault(player.queue.loop.mode === 'count' && player.queue.loop.initialCount === 3),
        new StringSelectMenuOptionBuilder()
          .setLabel('Repeat Track ×5')
          .setValue('count:5')
          .setDescription('Replay the current song 5 extra times')
          .setDefault(player.queue.loop.mode === 'count' && player.queue.loop.initialCount === 5),
      ),
  );

  return [row1, row2, repeatSelect];
}
