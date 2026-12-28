import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';

export const skipCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('skip').setDescription('Skip the currently playing track.'),
  category: 'playback',
  accessLevel: 'dj',
  requiresVoice: true,
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const skippedTitle = player.queue.current?.title ?? 'current track';
    await interaction.deferReply();
    const next = await player.skip();
    await interaction.editReply({
      embeds: [
        buildInfoEmbed(
          next
            ? `Skipped **${skippedTitle}**. Now playing **[${next.title}](${next.url})**.`
            : `Skipped **${skippedTitle}**. The queue is now empty.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
