import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildPlayerComponents, buildPlayerEmbed } from '../../embeds/index.js';

export const nowPlayingCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('nowplaying').setDescription('Show the interactive music player for the current track.'),
  category: 'playback',
  accessLevel: 'everyone',
  requiresPlayer: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    await interaction.reply({
      embeds: [buildPlayerEmbed(player)],
      components: buildPlayerComponents(player),
    });
  },
};
