import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const previousCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('previous').setDescription('Go back to the previous track in history.'),
  category: 'playback',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    await interaction.deferReply();
    const prev = await player.previous();
    await interaction.editReply({
      embeds: [
        buildInfoEmbed(
          `Now playing previous track: **[${prev.title}](${prev.url})** by *${prev.artist}*.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
