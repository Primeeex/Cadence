import { MessageFlags, type ChatInputCommandInteraction, type GuildMember } from 'discord.js';
import { LIMITS } from '../config/constants.js';
import type { BotContext, SlashCommand } from '../types/commands.js';
import { BotError, ErrorCode, formatUserError } from '../utils/errors.js';
import {
  checkTextChannelAllowed,
  evaluateAccessLevel,
  isElevatedMember,
  type MemberPermissionContext,
} from '../utils/permissions.js';
import { buildInfoEmbed } from '../embeds/info.embed.js';

export function extractMemberContext(member: GuildMember): MemberPermissionContext {
  return {
    userId: member.id,
    roleIds: [...member.roles.cache.keys()],
    permissionsBitfield: member.permissions.bitfield,
    voiceChannelId: member.voice.channelId,
  };
}

export async function safeReplyError(
  interaction: ChatInputCommandInteraction,
  message: string,
): Promise<void> {
  const embed = buildInfoEmbed(message, 'error');
  try {
    if (interaction.deferred || interaction.replied) {
      await interaction.editReply({ embeds: [embed], components: [] });
    } else {
      await interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral });
    }
  } catch {
    // Interaction token may have expired
  }
}

export async function handleChatCommand(
  interaction: ChatInputCommandInteraction,
  ctx: BotContext,
  commandMap: ReadonlyMap<string, SlashCommand>,
): Promise<void> {
  const command = commandMap.get(interaction.commandName);
  if (!command) {
    await safeReplyError(interaction, 'This command is no longer available.');
    return;
  }

  if (!interaction.inCachedGuild()) {
    await safeReplyError(interaction, 'Cadence commands can only be used inside a Discord server.');
    return;
  }

  const guildId = interaction.guildId;
  const userId = interaction.user.id;
  const memberCtx = extractMemberContext(interaction.member);

  // Per-user per-guild cooldown check
  const cooldownMs = command.cooldownMs ?? LIMITS.DEFAULT_COOLDOWN_MS;
  const remaining = ctx.cooldowns.consume(command.data.name, guildId, userId, cooldownMs);
  if (remaining > 0) {
    const secs = (remaining / 1000).toFixed(1);
    await safeReplyError(interaction, `Please wait **${secs}s** before using \`/${command.data.name}\` again.`);
    return;
  }

  try {
    const config = await ctx.db.guildSettings.getOrCreate(guildId);
    const elevated = isElevatedMember(memberCtx);

    if (!command.bypassChannelRestriction) {
      const channelCheck = checkTextChannelAllowed(interaction.channelId, config, elevated);
      if (!channelCheck.allowed) {
        await safeReplyError(interaction, channelCheck.reason ?? 'Command not allowed in this channel.');
        return;
      }
    }

    const player = ctx.music.get(guildId);
    const botVoiceId = player?.voiceChannelId ?? interaction.guild.members.me?.voice.channelId ?? null;

    if (command.requiresVoice || command.accessLevel === 'dj' || command.accessLevel === 'admin') {
      const effectiveLevel =
        command.accessLevel === 'everyone' && command.requiresVoice ? 'voice' : command.accessLevel;
      const accessCheck = evaluateAccessLevel(effectiveLevel, memberCtx, config, botVoiceId);
      if (!accessCheck.allowed) {
        await safeReplyError(interaction, accessCheck.reason ?? 'You do not have permission to use this command.');
        return;
      }
    }

    if (command.requiresPlayer && (!player || (!player.queue.current && player.queue.size === 0))) {
      throw new BotError(ErrorCode.NO_ACTIVE_PLAYER, 'There is no active music session in this server.');
    }

    await command.execute(interaction, ctx);
  } catch (err) {
    ctx.logger.warn(
      { err, command: interaction.commandName, guildId, userId },
      'Command execution failed',
    );
    await safeReplyError(interaction, formatUserError(err));
  }
}
