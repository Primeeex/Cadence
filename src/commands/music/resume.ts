import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const resumeCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('resume').setDescription('Resume paused playback.'),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const ok = player.resume();
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          ok ? 'Resumed playback.' : 'Playback is not currently paused.',
          ok ? 'success' : 'info',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
