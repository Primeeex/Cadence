import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';
import { formatDuration, parseTimestamp } from '../../utils/time.js';

export const seekCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('seek')
    .setDescription('Jump to a specific timestamp in the current track.')
    .addStringOption((opt) =>
      opt
        .setName('time')
        .setDescription('Timestamp such as 1:30, 01:02:03, 90, or 2m15s')
        .setRequired(true),
    ),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const raw = interaction.options.getString('time', true);
    const ms = parseTimestamp(raw);
    if (ms === null) {
      throw new BotError(ErrorCode.INVALID_ARGUMENT, 'Invalid timestamp format. Examples: `1:30`, `90`, `2m15s`.');
    }

    const player = ctx.music.get(interaction.guildId)!;
    await interaction.deferReply();
    const target = await player.seek(ms);
    await interaction.editReply({
      embeds: [buildInfoEmbed(`Seeked to **\`${formatDuration(target)}\`**.`, 'success', player.config.playerTheme)],
    });
  },
};
