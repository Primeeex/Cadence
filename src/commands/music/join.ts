import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const joinCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('join').setDescription('Join your current voice channel.'),
  category: 'playback',
  accessLevel: 'voice',
  requiresVoice: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const voiceChannel = interaction.member.voice.channel;
    if (!voiceChannel) {
      throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel first.');
    }

    await interaction.deferReply();
    const player = await ctx.music.getOrCreate(interaction.guildId);
    if (interaction.channel?.isSendable()) {
      player.setTextChannel(interaction.channel);
    }
    await player.connect(voiceChannel);
    await interaction.editReply({
      embeds: [buildInfoEmbed(`Joined <#${voiceChannel.id}>.`, 'success', player.config.playerTheme)],
    });
  },
};
