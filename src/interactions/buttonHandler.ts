import { MessageFlags, type ButtonInteraction } from 'discord.js';
import type { BotContext } from '../types/commands.js';
import { formatUserError } from '../utils/errors.js';
import { evaluateAccessLevel } from '../utils/permissions.js';
import {
  buildFavoritesMessage,
  buildHistoryMessage,
  buildInfoEmbed,
  buildLyricsMessage,
  buildPlayerComponents,
  buildPlayerEmbed,
  buildQueueMessage,
} from '../embeds/index.js';
import { extractMemberContext } from './commandHandler.js';
import { parseCustomId } from './customIds.js';

export async function handleButtonInteraction(
  interaction: ButtonInteraction,
  ctx: BotContext,
): Promise<void> {
  const parsed = parseCustomId(interaction.customId);
  if (!parsed || parsed.kind !== 'btn') return;

  if (!interaction.inCachedGuild()) {
    await interaction.reply({
      embeds: [buildInfoEmbed('Player controls only work inside a server.', 'error')],
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const guildId = interaction.guildId;
  const config = await ctx.db.guildSettings.getOrCreate(guildId);

  try {
    // Non-destructive read-only pagination buttons
    if (parsed.action === 'qpage') {
      const player = ctx.music.get(guildId);
      if (!player) {
        await interaction.reply({
          embeds: [buildInfoEmbed('No active queue right now.', 'info', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const page = Number(parsed.arg ?? 1);
      await interaction.update(buildQueueMessage(player, page));
      return;
    }

    if (parsed.action === 'hpage') {
      const items = await ctx.db.history.listByGuild(guildId, 100);
      await interaction.update(buildHistoryMessage(items, Number(parsed.arg ?? 1), config.playerTheme));
      return;
    }

    if (parsed.action === 'fpage') {
      const items = await ctx.db.favorites.list(interaction.user.id);
      await interaction.update(buildFavoritesMessage(items, Number(parsed.arg ?? 1), config.playerTheme));
      return;
    }

    if (parsed.action === 'lpage') {
      const player = ctx.music.get(guildId);
      const current = player?.queue.current;
      if (!current) {
        await interaction.reply({
          embeds: [buildInfoEmbed('No active track for lyrics pagination.', 'info', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      const result = await ctx.lyrics.findLyrics(current.title, current.artist);
      if (!result) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Lyrics are no longer available.', 'warning', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      await interaction.update(buildLyricsMessage(result, Number(parsed.arg ?? 1), config.playerTheme));
      return;
    }

    if (parsed.action === 'queue') {
      const player = ctx.music.get(guildId);
      if (!player) {
        await interaction.reply({
          embeds: [buildInfoEmbed('Nothing is queued right now.', 'info', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
        return;
      }
      await interaction.reply({ ...buildQueueMessage(player, 1), flags: MessageFlags.Ephemeral });
      return;
    }

    // Playback control buttons require active player + voice/DJ permissions
    const player = ctx.music.get(guildId);
    if (!player) {
      await interaction.reply({
        embeds: [buildInfoEmbed('There is no active music session in this server.', 'warning', config.playerTheme)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const memberCtx = extractMemberContext(interaction.member);
    const botVoiceId = player.voiceChannelId ?? interaction.guild.members.me?.voice.channelId ?? null;
    const destructive = parsed.action === 'stop' || parsed.action === 'skip' || parsed.action === 'shuffle';
    const check = evaluateAccessLevel(destructive ? 'dj' : 'voice', memberCtx, config, botVoiceId);
    if (!check.allowed) {
      await interaction.reply({
        embeds: [buildInfoEmbed(check.reason ?? 'Permission denied.', 'error', config.playerTheme)],
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    switch (parsed.action) {
      case 'pause':
        player.pause();
        await interaction.update({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'resume':
        player.resume();
        await interaction.update({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'skip':
        await interaction.deferUpdate();
        await player.skip();
        await interaction.editReply({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'prev':
        await interaction.deferUpdate();
        await player.previous();
        await interaction.editReply({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'stop':
        await interaction.deferUpdate();
        await player.stop();
        await interaction.editReply({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'shuffle':
        player.shuffle();
        await interaction.update({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      case 'loop':
        player.cycleLoopMode();
        await interaction.update({ embeds: [buildPlayerEmbed(player)], components: buildPlayerComponents(player) });
        return;
      default:
        await interaction.reply({
          embeds: [buildInfoEmbed('Unknown button action.', 'error', config.playerTheme)],
          flags: MessageFlags.Ephemeral,
        });
    }
  } catch (err) {
    ctx.logger.warn({ err, customId: interaction.customId, guildId }, 'Button interaction failed');
    const embed = buildInfoEmbed(formatUserError(err), 'error', config.playerTheme);
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ embeds: [embed], flags: MessageFlags.Ephemeral }).catch(() => {});
    } else {
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral }).catch(() => {});
    }
  }
}
