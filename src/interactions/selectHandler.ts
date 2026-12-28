import crypto from 'node:crypto';
import { MessageFlags, type StringSelectMenuInteraction } from 'discord.js';
import type { BotContext, CommandCategory } from '../types/commands.js';
import type { LoopMode, RequesterInfo, Track } from '../types/music.js';
import { formatUserError } from '../utils/errors.js';
import { evaluateAccessLevel } from '../utils/permissions.js';
import {
  buildHelpMessage,
  buildInfoEmbed,
  buildPlayerComponents,
  buildPlayerEmbed,
} from '../embeds/index.js';
import { extractMemberContext } from './commandHandler.js';
import { parseCustomId } from './customIds.js';

export async function handleSelectInteraction(
  interaction: StringSelectMenuInteraction,
  ctx: BotContext,
): Promise<void> {
  const parsed = parseCustomId(interaction.customId);
  if (!parsed || parsed.kind !== 'sel') return;

  if (!interaction.inCachedGuild()) {
    await interaction.reply({
      embeds: [buildInfoEmbed('Select menus only work inside a server.', 'error')],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const guildId = interaction.guildId;
  const config = await ctx.db.guildSettings.getOrCreate(guildId);
  const value = interaction.values[0];
  if (!value) return;

  try {
    if (parsed.action === 'help') {
      const category = value as CommandCategory | 'all';
      await interaction.update(
        buildHelpMessage(ctx.commands, category, config.playerTheme, ctx.env.BOT_REPOSITORY_URL),
      );
      return;
    }

    if (parsed.action === 'loop') {
      const player = ctx.music.get(guildId);
      if (!player) {
        await interaction.reply({
          embeds: [buildInfoEmbed('There is no active player in this server.', 'warning', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const memberCtx = extractMemberContext(interaction.member);
      const check = evaluateAccessLevel('voice', memberCtx, config, player.voiceChannelId);
      if (!check.allowed) {
        await interaction.reply({
          embeds: [buildInfoEmbed(check.reason ?? 'Join the bot voice channel first.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      if (value.startsWith('count:')) {
        const count = Number(value.split(':')[1] ?? 3);
        player.setLoopMode('count', Number.isFinite(count) ? count : 3);
      } else if (value === 'off' || value === 'track' || value === 'queue') {
        player.setLoopMode(value as LoopMode);
      }
      await interaction.update({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
      return;
    }

    if (parsed.action === 'search') {
      const cacheKey = parsed.arg ?? '';
      const entry = ctx.searchCache.get(cacheKey);
      if (!entry) {
        await interaction.reply({
          embeds: [buildInfoEmbed('These search results have expired. Run `/search` again.', 'warning', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      if (entry.userId !== interaction.user.id) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Only the user who ran `/search` can pick from this menu.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const index = Number(value);
      const selected = entry.tracks[index];
      if (!selected) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Invalid track selection.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const voiceChannel = interaction.member.voice.channel;
      if (!voiceChannel) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Join a voice channel first to play this track.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferUpdate();
      const player = await ctx.music.getOrCreate(guildId);
      if (interaction.channel?.isSendable()) {
        player.setTextChannel(interaction.channel);
      }
      await player.connect(voiceChannel);

      const wasIdle = !player.queue.current;
      player.queue.add(selected);
      if (wasIdle) {
        await player.playTrack();
      }

      ctx.searchCache.delete(cacheKey);
      await interaction.editReply({
        embeds: [
          buildInfoEmbed(
            wasIdle
              ? `Now playing **[${selected.title}](${selected.url})** by *${selected.artist}*.`
              : `Queued **[${selected.title}](${selected.url})** by *${selected.artist}* at position **#${player.queue.size}**.`,
            'success',
            config.playerTheme,
          ),
        ],
        components: [],
      });
      return;
    }

    if (parsed.action === 'radio') {
      const station = await ctx.radio.getStationById(value);
      if (!station) {
        await interaction.reply({
          embeds: [buildInfoEmbed('That radio station is no longer cached. Run `/radio` again.', 'warning', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      const voiceChannel = interaction.member.voice.channel;
      if (!voiceChannel) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Join a voice channel first to tune into live radio.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }

      await interaction.deferUpdate();
      const player = await ctx.music.getOrCreate(guildId);
      if (interaction.channel?.isSendable()) {
        player.setTextChannel(interaction.channel);
      }
      await player.connect(voiceChannel);

      const requester: RequesterInfo = {
        id: interaction.user.id,
        tag: interaction.user.tag,
        displayName: interaction.member.displayName,
        avatarUrl: interaction.user.displayAvatarURL(),
      };
      const radioTrack: Track = {
        id: crypto.randomUUID(),
        title: station.name,
        artist: `${station.genre} • ${station.country}`,
        url: station.streamUrl,
        source: 'radio',
        durationMs: 0,
        artworkUrl: station.artworkUrl,
        isLive: true,
        requester,
      };

      player.queue.clearAll();
      player.queue.add(radioTrack);
      await player.playTrack();

      await interaction.editReply({
        embeds: [
          buildInfoEmbed(
            `Tuned into live radio station **${station.name}** (*${station.genre}*).`,
            'success',
            config.playerTheme,
          ),
        ],
        components: [],
      });
    }
  } catch (err) {
    ctx.logger.warn({ err, customId: interaction.customId, guildId }, 'Select menu interaction failed');
    const embed = buildInfoEmbed(formatUserError(err), 'error', config.playerTheme);
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
}
