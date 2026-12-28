import { SlashCommandBuilder } from 'discord.js';
import { LIMITS } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';
import { formatDuration, parseTimestamp } from '../../utils/time.js';

export const forwardCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('forward')
    .setDescription('Skip forward in the current track.')
    .addStringOption((opt) =>
      opt.setName('time').setDescription('Amount to skip forward (default: 15s, e.g. 30, 1:00, 45s)').setRequired(false),
    ),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const raw = interaction.options.getString('time');
    const deltaMs = raw ? parseTimestamp(raw) : LIMITS.DEFAULT_SEEK_STEP_MS;
    if (deltaMs === null || deltaMs <= 0) {
      throw new BotError(ErrorCode.INVALID_ARGUMENT, 'Provide a positive time value such as `15s`, `30`, or `1:00`.');
    }

    const player = ctx.music.get(interaction.guildId)!;
    await interaction.deferReply();
    const target = await player.seek(player.currentPositionMs + deltaMs);
    await interaction.editReply({
      embeds: [buildInfoEmbed(`Skipped forward to **\`${formatDuration(target)}\`**.`, 'success', player.config.playerTheme)],
    });
  },
};
