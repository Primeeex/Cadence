import {
  ActionRowBuilder,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { EMOJIS } from '../config/constants.js';
import { makeSelectId } from '../interactions/customIds.js';
import type { PlayerTheme, RadioStation, Track } from '../types/music.js';
import { formatDuration, truncate } from '../utils/time.js';
import { formatSourceLabel } from './player.embed.js';
import { getThemePalette } from './theme.js';

export function buildSearchMessage(
  query: string,
  tracks: readonly Track[],
  cacheKey: string,
  theme: PlayerTheme = 'midnight',
) {
  const palette = getThemePalette(theme);
  const shown = tracks.slice(0, 10);

  const lines = shown.map(
    (t, idx) =>
      `\`${idx + 1}.\` [${truncate(t.title, 65)}](${t.url})\n   *${truncate(t.artist, 45)}* • \`${formatDuration(t.durationMs, t.isLive)}\` • ${formatSourceLabel(t.source)}`,
  );

  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.music} Search Results`)
    .setDescription(`Query: **${truncate(query, 100)}**\n\n${lines.join('\n')}`)
    .setFooter({ text: 'Choose a track from the menu below within 5 minutes.' });

  const select = new StringSelectMenuBuilder()
    .setCustomId(makeSelectId('search', cacheKey))
    .setPlaceholder('Select a song to play or queue…')
    .addOptions(
      shown.map((t, idx) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(truncate(`${idx + 1}. ${t.title}`, 100))
          .setDescription(truncate(`${t.artist} • ${formatDuration(t.durationMs, t.isLive)}`, 100))
          .setValue(String(idx)),
      ),
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
  };
}

export function buildRadioSelectMessage(
  stations: readonly RadioStation[],
  query: string | null,
  theme: PlayerTheme = 'midnight',
) {
  const palette = getThemePalette(theme);
  const shown = stations.slice(0, 15);

  const lines = shown.map(
    (s, idx) =>
      `\`${idx + 1}.\` **${truncate(s.name, 60)}** — *${truncate(s.genre, 35)}* (${s.country}${s.bitrate ? ` • ${s.bitrate} kbps` : ''})`,
  );

  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.radio} Live Radio Stations`)
    .setDescription(
      `${query ? `Showing stations matching **${truncate(query, 80)}**\n\n` : 'Pick a station below to start 24/7 live radio playback.\n\n'}${lines.join('\n')}`,
    )
    .setFooter({ text: 'Powered by Radio Browser & curated streams' });

  const select = new StringSelectMenuBuilder()
    .setCustomId(makeSelectId('radio'))
    .setPlaceholder('Select a radio station…')
    .addOptions(
      shown.map((s) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(truncate(s.name, 100))
          .setDescription(truncate(`${s.genre} • ${s.country}`, 100))
          .setValue(s.id),
      ),
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
  };
}
