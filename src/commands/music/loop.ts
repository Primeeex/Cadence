import { SlashCommandBuilder } from 'discord.js';
import { LIMITS } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import type { LoopMode } from '../../types/music.js';
import { buildInfoEmbed, formatLoopLabel } from '../../embeds/index.js';

export const loopCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('loop')
    .setDescription('Configure repeat mode: off, current song, entire queue, or a set count.')
    .addStringOption((opt) =>
      opt
        .setName('mode')
        .setDescription('Repeat mode to apply (omit to cycle modes)')
        .setRequired(false)
        .addChoices(
          { name: 'Off', value: 'off' },
          { name: 'Current Track', value: 'track' },
          { name: 'Entire Queue', value: 'queue' },
          { name: 'Repeat Selected Number of Times', value: 'count' },
        ),
    )
    .addIntegerOption((opt) =>
      opt
        .setName('count')
        .setDescription('Extra replays for Count mode (1-100)')
        .setMinValue(1)
        .setMaxValue(LIMITS.MAX_LOOP_COUNT)
        .setRequired(false),
    ),
  category: 'queue',
  accessLevel: 'voice',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const mode = interaction.options.getString('mode') as LoopMode | null;
    const count = interaction.options.getInteger('count') ?? 3;

    const state = mode ? player.setLoopMode(mode, count) : player.cycleLoopMode();
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          `Repeat mode set to **${formatLoopLabel(state)}**.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
