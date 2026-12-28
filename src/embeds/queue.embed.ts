import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } from 'discord.js';
import { EMOJIS, LIMITS } from '../config/constants.js';
import type { GuildPlayer } from '../music/guildPlayer.js';
import { makeButtonId } from '../interactions/customIds.js';
import { paginateItems } from '../utils/pagination.js';
import { formatDuration, truncate } from '../utils/time.js';
import { formatLoopLabel } from './player.embed.js';
import { getThemePalette } from './theme.js';

export function buildQueueMessage(player: GuildPlayer, requestedPage = 1) {
  const palette = getThemePalette(player.config.playerTheme);
  const snapshot = player.queue.getSnapshot();
  const slice = paginateItems(snapshot.upcoming, requestedPage, LIMITS.QUEUE_PAGE_SIZE);

  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.queue} Music Queue`)
    .setTimestamp();

  const sections: string[] = [];

  if (snapshot.current) {
    sections.push(
      `**Now Playing**\n[${truncate(snapshot.current.title, 70)}](${snapshot.current.url}) — *${truncate(snapshot.current.artist, 40)}* • \`${formatDuration(snapshot.current.durationMs, snapshot.current.isLive)}\` • <@${snapshot.current.requester.id}>`,
    );
  } else {
    sections.push('**Now Playing**\nNothing currently playing.');
  }

  if (slice.items.length === 0) {
    sections.push('\n**Up Next**\nNo upcoming tracks. Add songs with `/play` or `/search`.');
  } else {
    const lines = slice.items.map((track, idx) => {
      const pos = slice.startIndex + idx + 1;
      return `\`${pos}.\` [${truncate(track.title, 58)}](${track.url}) — *${truncate(track.artist, 30)}* • \`${formatDuration(track.durationMs, track.isLive)}\` • <@${track.requester.id}>`;
    });
    sections.push(`\n**Up Next (${snapshot.upcoming.length})**\n${lines.join('\n')}`);
  }

  embed.setDescription(truncate(sections.join('\n'), 4000));

  const durationSummary =
    snapshot.upcoming.length === 0
      ? '0:00'
      : `${formatDuration(snapshot.totalUpcomingDurationMs)}${snapshot.hasUnknownDuration ? '+' : ''}`;

  embed.addFields(
    { name: 'Total Duration', value: durationSummary, inline: true },
    { name: 'Repeat', value: formatLoopLabel(snapshot.loop), inline: true },
    { name: 'Shuffle', value: snapshot.shuffled ? 'On' : 'Off', inline: true },
  );

  embed.setFooter({
    text: `Page ${slice.page}/${slice.totalPages} • ${snapshot.upcoming.length} upcoming • Volume ${player.volume}%`,
  });

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(makeButtonId('qpage', String(Math.max(1, slice.page - 1))))
      .setLabel('◀ Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(slice.page <= 1),
    new ButtonBuilder()
      .setCustomId(makeButtonId('qpage', String(Math.min(slice.totalPages, slice.page + 1))))
      .setLabel('Next ▶')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(slice.page >= slice.totalPages),
    new ButtonBuilder()
      .setCustomId(makeButtonId('shuffle'))
      .setEmoji(EMOJIS.shuffle)
      .setLabel('Shuffle')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(snapshot.upcoming.length < 2),
  );

  return { embeds: [embed], components: [row] };
}
