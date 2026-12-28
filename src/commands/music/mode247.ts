import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const mode247Command: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('247')
    .setDescription('Enable or disable 24/7 voice-channel presence for this server.')
    .addBooleanOption((opt) =>
      opt.setName('enabled').setDescription('Turn 24/7 mode on or off (omit to toggle)').setRequired(false),
    ),
  category: 'config',
  accessLevel: 'dj',
  requiresVoice: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const currentConfig = await ctx.db.guildSettings.getOrCreate(interaction.guildId);
    const requested = interaction.options.getBoolean('enabled');
    const next = requested ?? !currentConfig.mode247;
    const voiceChannel = interaction.member.voice.channel;

    if (next && !voiceChannel) {
      throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel to enable 24/7 mode.');
    }

    const updated = await ctx.db.guildSettings.update(interaction.guildId, {
      mode247: next,
      mode247ChannelId: next ? voiceChannel?.id ?? null : null,
      mode247TextChannelId: next ? interaction.channelId : null,
    });

    const player = await ctx.music.getOrCreate(interaction.guildId);
    player.updateConfig(updated);
    player.setMode247(next);

    if (next && voiceChannel) {
      if (interaction.channel?.isSendable()) {
        player.setTextChannel(interaction.channel);
      }
      await player.connect(voiceChannel);
    }

    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          next
            ? `24/7 mode is now **enabled** in <#${voiceChannel!.id}>.`
            : '24/7 mode is now **disabled**. The bot will leave automatically after inactivity.',
          'success',
          updated.playerTheme,
        ),
      ],
    });
  },
};
