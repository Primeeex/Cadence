import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const pauseCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('pause').setDescription('Pause the currently playing track.'),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const ok = player.pause();
    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          ok ? 'Paused playback. Use `/resume` to continue.' : 'Playback is already paused.',
          ok ? 'success' : 'info',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
