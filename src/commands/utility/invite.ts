import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, SlashCommandBuilder } from 'discord.js';
import { DISCORD_PERMISSION_BITS } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import { getThemePalette } from '../../embeds/index.js';

export const inviteCommand: SlashCommand = {
  data: new SlashCommandBuilder().setName('invite').setDescription('Get the invite link to add Cadence to your server.'),
  category: 'utility',
  accessLevel: 'everyone',
  bypassChannelRestriction: true,
  async execute(interaction, ctx) {
    const theme = interaction.inCachedGuild()
      ? (await ctx.db.guildSettings.getOrCreate(interaction.guildId)).playerTheme
      : 'midnight';

    const inviteUrl = `https://discord.com/oauth2/authorize?client_id=${encodeURIComponent(ctx.env.DISCORD_CLIENT_ID)}&permissions=${DISCORD_PERMISSION_BITS}&scope=bot%20applications.commands`;

    const embed = new EmbedBuilder()
      .setColor(getThemePalette(theme).primary)
      .setTitle('Invite Cadence')
      .setDescription(
        `Add **Cadence** to another Discord server or inspect the open-source code on GitHub.\n\n• **Invite:** [Add to Server](${inviteUrl})\n• **Source:** [Primeeex/cadence](${ctx.env.BOT_REPOSITORY_URL})`,
      );

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel('Invite Bot').setStyle(ButtonStyle.Link).setURL(inviteUrl),
      new ButtonBuilder().setLabel('GitHub').setStyle(ButtonStyle.Link).setURL(ctx.env.BOT_REPOSITORY_URL),
    );

    if (ctx.env.BOT_SUPPORT_URL) {
      row.addComponents(
        new ButtonBuilder().setLabel('Support').setStyle(ButtonStyle.Link).setURL(ctx.env.BOT_SUPPORT_URL),
      );
    }

    await interaction.reply({ embeds: [embed], components: [row] });
  },
};
