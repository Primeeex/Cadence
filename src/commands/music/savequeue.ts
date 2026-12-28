import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const saveQueueCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('savequeue')
    .setDescription('Save the current server queue to the database so you can reload it later.')
    .addStringOption((opt) =>
      opt.setName('name').setDescription('Name for the saved queue').setRequired(true).setMaxLength(40),
    )
    .addStringOption((opt) =>
      opt.setName('description').setDescription('Optional description').setRequired(false).setMaxLength(120),
    ),
  category: 'queue',
  accessLevel: 'dj',
  requiresPlayer: true,
  cooldownMs: 4_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const player = ctx.music.get(interaction.guildId)!;
    const name = interaction.options.getString('name', true).trim();
    const description = interaction.options.getString('description')?.trim() || undefined;
    const serialized = player.queue.serialize();

    if (serialized.length === 0) {
      throw new BotError(ErrorCode.EMPTY_RESULTS, 'There are no tracks in the queue to save.');
    }

    const saved = await ctx.db.savedQueues.save({
      guildId: interaction.guildId,
      name,
      createdById: interaction.user.id,
      description,
      tracks: serialized,
    });

    await interaction.reply({
      embeds: [
        buildInfoEmbed(
          `Saved **${saved.trackCount}** tracks as queue **\`${saved.name}\`**. Restore it anytime with \`/loadqueue ${saved.name}\`.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
};
