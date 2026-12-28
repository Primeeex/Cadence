import { PermissionsBitField, type VoiceBasedChannel } from 'discord.js';
import { BotError, ErrorCode } from './errors.js';
import type { GuildConfig } from '../types/database.js';
import type { AccessLevel } from '../types/commands.js';

export interface MemberPermissionContext {
  userId: string;
  roleIds: readonly string[];
  permissionsBitfield: bigint;
  voiceChannelId: string | null;
}

export interface ChannelPermissionCheck {
  allowed: boolean;
  reason?: string;
}

/**
 * Pure helper: checks whether a member has Administrator or Manage Guild permissions.
 */
export function isElevatedMember(ctx: MemberPermissionContext): boolean {
  const perms = new PermissionsBitField(ctx.permissionsBitfield);
  return (
    perms.has(PermissionsBitField.Flags.Administrator) ||
    perms.has(PermissionsBitField.Flags.ManageGuild) ||
    perms.has(PermissionsBitField.Flags.MoveMembers)
  );
}

/**
 * Pure helper: checks whether a member holds the configured DJ role or elevated perms.
 * If no DJ role is configured in the guild, any member in the same voice channel may act as DJ.
 */
export function hasDjAccess(ctx: MemberPermissionContext, config: Pick<GuildConfig, 'djRoleId'>): boolean {
  if (isElevatedMember(ctx)) return true;
  if (!config.djRoleId) return true;
  return ctx.roleIds.includes(config.djRoleId);
}

/**
 * Pure helper: checks voice-channel alignment between user and bot.
 */
export function checkVoiceChannelAlignment(
  userVoiceChannelId: string | null,
  botVoiceChannelId: string | null,
  allowElevatedBypass: boolean,
  isElevated: boolean,
): ChannelPermissionCheck {
  if (allowElevatedBypass && isElevated) {
    return { allowed: true };
  }
  if (!userVoiceChannelId) {
    return {
      allowed: false,
      reason: 'Join a voice channel first to use this command.',
    };
  }
  if (botVoiceChannelId && userVoiceChannelId !== botVoiceChannelId) {
    return {
      allowed: false,
      reason: 'You must be in the same voice channel as the bot to control playback.',
    };
  }
  return { allowed: true };
}

/**
 * Pure helper: checks restricted text channels configured in /settings.
 */
export function checkTextChannelAllowed(
  channelId: string,
  config: Pick<GuildConfig, 'restrictedChannelIds'>,
  isElevated: boolean,
): ChannelPermissionCheck {
  if (isElevated || config.restrictedChannelIds.length === 0) {
    return { allowed: true };
  }
  if (config.restrictedChannelIds.includes(channelId)) {
    return { allowed: true };
  }
  const mentions = config.restrictedChannelIds.map((id) => `<#${id}>`).join(', ');
  return {
    allowed: false,
    reason: `Music commands are restricted to: ${mentions}.`,
  };
}

/**
 * Pure helper: enforces AccessLevel policy for commands and interactive controls.
 */
export function evaluateAccessLevel(
  level: AccessLevel,
  member: MemberPermissionContext,
  config: Pick<GuildConfig, 'djRoleId'>,
  botVoiceChannelId: string | null,
): ChannelPermissionCheck {
  const elevated = isElevatedMember(member);

  if (level === 'admin') {
    const perms = new PermissionsBitField(member.permissionsBitfield);
    if (!perms.has(PermissionsBitField.Flags.Administrator) && !perms.has(PermissionsBitField.Flags.ManageGuild)) {
      return {
        allowed: false,
        reason: 'You need the **Manage Server** or **Administrator** permission to do that.',
      };
    }
    return { allowed: true };
  }

  if (level === 'dj') {
    if (!hasDjAccess(member, config)) {
      return {
        allowed: false,
        reason: config.djRoleId
          ? `This action requires the <@&${config.djRoleId}> DJ role or **Manage Server** permission.`
          : 'You do not have permission to perform this DJ action.',
      };
    }
    return checkVoiceChannelAlignment(member.voiceChannelId, botVoiceChannelId, true, elevated);
  }

  if (level === 'voice') {
    return checkVoiceChannelAlignment(member.voiceChannelId, botVoiceChannelId, false, elevated);
  }

  return { allowed: true };
}

/**
 * Verifies the bot itself has Connect + Speak (+ ViewChannel) permissions in a voice channel.
 */
export function assertBotVoicePermissions(channel: VoiceBasedChannel): void {
  const me = channel.guild.members.me;
  if (!me) return;
  const perms = channel.permissionsFor(me);
  if (!perms) return;

  const missing: string[] = [];
  if (!perms.has(PermissionsBitField.Flags.ViewChannel)) missing.push('View Channel');
  if (!perms.has(PermissionsBitField.Flags.Connect)) missing.push('Connect');
  if (!perms.has(PermissionsBitField.Flags.Speak)) missing.push('Speak');

  if (missing.length > 0) {
    throw new BotError(
      ErrorCode.MISSING_PERMISSIONS,
      `I am missing required permissions in <#${channel.id}>: **${missing.join(', ')}**.`,
    );
  }

  if (channel.userLimit > 0 && channel.members.size >= channel.userLimit && !perms.has(PermissionsBitField.Flags.MoveMembers)) {
    throw new BotError(
      ErrorCode.VOICE_CONNECTION_FAILED,
      `<#${channel.id}> is currently full.`,
    );
  }
}
