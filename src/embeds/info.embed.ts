import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
} from 'discord.js';
import { EMOJIS, LIMITS } from '../config/constants.js';
import { makeButtonId, makeSelectId } from '../interactions/customIds.js';
import type { SlashCommand, CommandCategory } from '../types/commands.js';
import type { GuildConfig, FavoriteTrackDTO, PlayHistoryDTO } from '../types/database.js';
import type { LyricsResult, PlayerTheme } from '../types/music.js';
import { paginateItems } from '../utils/pagination.js';
import { formatDuration, truncate } from '../utils/time.js';
import { getThemePalette } from './theme.js';

export type NoticeVariant = 'success' | 'info' | 'warning' | 'error';

export function buildInfoEmbed(
  description: string,
  variant: NoticeVariant = 'info',
  theme: PlayerTheme = 'midnight',
  title?: string,
): EmbedBuilder {
  const palette = getThemePalette(theme);
  const color =
    variant === 'success'
      ? palette.success
      : variant === 'warning'
        ? palette.warning
        : variant === 'error'
          ? palette.error
          : palette.primary;

  const emoji =
    variant === 'success'
      ? EMOJIS.check
      : variant === 'warning'
        ? EMOJIS.warn
        : variant === 'error'
          ? EMOJIS.cross
          : EMOJIS.info;

  const embed = new EmbedBuilder().setColor(color).setDescription(`${emoji} ${description}`);
  if (title) embed.setTitle(title);
  return embed;
}

export function buildLyricsMessage(
  result: LyricsResult,
  page = 1,
  theme: PlayerTheme = 'midnight',
) {
  const palette = getThemePalette(theme);

  if (result.url && !result.plainLyrics && !result.syncedLyrics) {
    const embed = new EmbedBuilder()
      .setColor(palette.primary)
      .setTitle(`${EMOJIS.lyrics} ${truncate(result.title, 200)}`)
      .setURL(result.url)
      .setDescription(`**${result.artist}**\n\nFull lyrics are available on **${result.source}**:\n[Open Lyrics Page](${result.url})`)
      .setFooter({ text: `Source: ${result.source}` });
    return { embeds: [embed], components: [] };
  }

  const raw = (result.plainLyrics ?? result.syncedLyrics ?? '').trim();
  const chunks: string[] = [];
  let cursor = 0;
  while (cursor < raw.length) {
    let end = cursor + LIMITS.LYRICS_CHUNK_SIZE;
    if (end < raw.length) {
      const nl = raw.lastIndexOf('\n', end);
      if (nl > cursor + 500) end = nl;
    }
    chunks.push(raw.slice(cursor, end).trim());
    cursor = end;
  }
  if (chunks.length === 0) chunks.push('No lyrics text available.');

  const safePage = Math.max(1, Math.min(chunks.length, page));
  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.lyrics} ${truncate(result.title, 200)}`)
    .setDescription(`*${result.artist}*\n\n${chunks[safePage - 1]}`)
    .setFooter({ text: `Source: ${result.source} • Page ${safePage}/${chunks.length}` });

  const components =
    chunks.length > 1
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(makeButtonId('lpage', String(safePage - 1)))
              .setLabel('◀ Previous')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(safePage <= 1),
            new ButtonBuilder()
              .setCustomId(makeButtonId('lpage', String(safePage + 1)))
              .setLabel('Next ▶')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(safePage >= chunks.length),
          ),
        ]
      : [];

  return { embeds: [embed], components };
}

export function buildFavoritesMessage(
  items: readonly FavoriteTrackDTO[],
  page = 1,
  theme: PlayerTheme = 'midnight',
) {
  const palette = getThemePalette(theme);
  const slice = paginateItems(items, page, LIMITS.FAVORITES_PAGE_SIZE);

  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.heart} Your Favorite Tracks`)
    .setDescription(
      slice.items.length === 0
        ? 'You have not saved any favorites yet. Use `/favorite` while a song is playing!'
        : slice.items
            .map(
              (f, idx) =>
                `\`${slice.startIndex + idx + 1}.\` [${truncate(f.title, 60)}](${f.url}) — *${truncate(f.artist, 35)}* • \`${formatDuration(f.durationMs, f.isLive)}\``,
            )
            .join('\n'),
    )
    .setFooter({ text: `Page ${slice.page}/${slice.totalPages} • ${items.length} saved` });

  const components =
    slice.totalPages > 1
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(makeButtonId('fpage', String(slice.page - 1)))
              .setLabel('◀ Previous')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(slice.page <= 1),
            new ButtonBuilder()
              .setCustomId(makeButtonId('fpage', String(slice.page + 1)))
              .setLabel('Next ▶')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(slice.page >= slice.totalPages),
          ),
        ]
      : [];

  return { embeds: [embed], components };
}

export function buildHistoryMessage(
  items: readonly PlayHistoryDTO[],
  page = 1,
  theme: PlayerTheme = 'midnight',
) {
  const palette = getThemePalette(theme);
  const slice = paginateItems(items, page, LIMITS.HISTORY_PAGE_SIZE);

  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.history} Recently Played`)
    .setDescription(
      slice.items.length === 0
        ? 'No playback history has been recorded in this server yet.'
        : slice.items
            .map(
              (h, idx) =>
                `\`${slice.startIndex + idx + 1}.\` [${truncate(h.title, 58)}](${h.url}) — *${truncate(h.artist, 30)}* • \`${formatDuration(h.durationMs, h.isLive)}\` • <t:${Math.floor(h.playedAt.getTime() / 1000)}:R>`,
            )
            .join('\n'),
    )
    .setFooter({ text: `Page ${slice.page}/${slice.totalPages} • ${items.length} entries` });

  const components =
    slice.totalPages > 1
      ? [
          new ActionRowBuilder<ButtonBuilder>().addComponents(
            new ButtonBuilder()
              .setCustomId(makeButtonId('hpage', String(slice.page - 1)))
              .setLabel('◀ Previous')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(slice.page <= 1),
            new ButtonBuilder()
              .setCustomId(makeButtonId('hpage', String(slice.page + 1)))
              .setLabel('Next ▶')
              .setStyle(ButtonStyle.Secondary)
              .setDisabled(slice.page >= slice.totalPages),
          ),
        ]
      : [];

  return { embeds: [embed], components };
}

export function buildSettingsEmbed(config: GuildConfig): EmbedBuilder {
  const palette = getThemePalette(config.playerTheme);
  return new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.settings} Server Music Settings`)
    .addFields(
      { name: 'DJ Role', value: config.djRoleId ? `<@&${config.djRoleId}>` : 'None (everyone in VC)', inline: true },
      { name: 'Default Volume', value: `${config.defaultVolume}%`, inline: true },
      { name: 'Max Queue Size', value: `${config.maxQueueSize} tracks`, inline: true },
      { name: 'Default Repeat', value: config.defaultRepeatMode.toUpperCase(), inline: true },
      { name: 'Default Autoplay', value: config.defaultAutoplay ? 'Enabled' : 'Disabled', inline: true },
      { name: '24/7 Mode', value: config.mode247 ? `Enabled ${config.mode247ChannelId ? `(<#${config.mode247ChannelId}>)` : ''}` : 'Disabled', inline: true },
      { name: 'Announcement Channel', value: config.announcementChannelId ? `<#${config.announcementChannelId}>` : 'Command channel', inline: true },
      { name: 'Delete Old Player', value: config.deleteOldPlayer ? 'Yes' : 'No', inline: true },
      { name: 'Language', value: config.language.toUpperCase(), inline: true },
      { name: 'Player Theme', value: palette.name, inline: true },
      {
        name: 'Restricted Channels',
        value:
          config.restrictedChannelIds.length > 0
            ? config.restrictedChannelIds.map((id) => `<#${id}>`).join(', ')
            : 'All text channels',
        inline: false,
      },
    )
    .setFooter({ text: 'Use /settings <option> to change any setting.' });
}

const CATEGORY_META: Record<CommandCategory, { label: string; emoji: string; description: string }> = {
  playback: { label: 'Playback & Discovery', emoji: EMOJIS.play, description: 'Play, search, seek, radio, lyrics, and autoplay' },
  queue: { label: 'Queue Management', emoji: EMOJIS.queue, description: 'View, shuffle, loop, remove, move, save, and load queues' },
  library: { label: 'Library & Playlists', emoji: EMOJIS.playlist, description: 'Favorites, history, and personal saved playlists' },
  config: { label: 'Server Configuration', emoji: EMOJIS.settings, description: 'DJ role, defaults, channels, 24/7, and theme' },
  utility: { label: 'Utility & Info', emoji: EMOJIS.info, description: 'Help, latency, statistics, and invite link' },
};

export function buildHelpMessage(
  commands: readonly SlashCommand[],
  category: CommandCategory | 'all' = 'all',
  theme: PlayerTheme = 'midnight',
  repositoryUrl = 'https://github.com/Primeeex/cadence',
) {
  const palette = getThemePalette(theme);
  const embed = new EmbedBuilder()
    .setColor(palette.primary)
    .setTitle(`${EMOJIS.music} Cadence — Command Guide`)
    .setFooter({ text: `Open Source • ${repositoryUrl}` });

  const filtered =
    category === 'all' ? commands : commands.filter((cmd) => cmd.category === category);

  if (category === 'all') {
    const groups = new Map<CommandCategory, SlashCommand[]>();
    for (const cmd of commands) {
      const list = groups.get(cmd.category) ?? [];
      list.push(cmd);
      groups.set(cmd.category, list);
    }

    embed.setDescription(
      'Select a category below to view detailed descriptions for every slash command.\n\n' +
        '*Note: Spotify links are resolved by metadata only; direct audio is matched via YouTube/SoundCloud.*',
    );

    for (const [cat, cmds] of groups.entries()) {
      const meta = CATEGORY_META[cat];
      embed.addFields({
        name: `${meta.emoji} ${meta.label} (${cmds.length})`,
        value: cmds.map((c) => `\`/${c.data.name}\``).join(', '),
        inline: false,
      });
    }
  } else {
    const meta = CATEGORY_META[category];
    embed.setDescription(
      `**${meta.emoji} ${meta.label}** — ${meta.description}\n\n` +
        filtered.map((c) => `**\`/${c.data.name}\`** — ${c.data.description}`).join('\n'),
    );
  }

  const select = new StringSelectMenuBuilder()
    .setCustomId(makeSelectId('help'))
    .setPlaceholder('Browse command category…')
    .addOptions(
      new StringSelectMenuOptionBuilder()
        .setLabel('All Commands')
        .setValue('all')
        .setDescription('Overview of every available command')
        .setDefault(category === 'all'),
      ...(Object.keys(CATEGORY_META) as CommandCategory[]).map((cat) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(CATEGORY_META[cat].label)
          .setValue(cat)
          .setEmoji(CATEGORY_META[cat].emoji)
          .setDescription(CATEGORY_META[cat].description)
          .setDefault(category === cat),
      ),
    );

  return {
    embeds: [embed],
    components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)],
  };
}
