import { ChannelType, PermissionFlagsBits, SlashCommandBuilder } from 'discord.js';
import { LIMITS, SUPPORTED_LANGUAGES } from '../../config/constants.js';
import type { SlashCommand } from '../../types/commands.js';
import type { LoopMode, PlayerTheme } from '../../types/music.js';
import { buildInfoEmbed, buildSettingsEmbed } from '../../embeds/index.js';

export const settingsCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('settings')
    .setDescription('Configure persistent server music settings.')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addSubcommand((sub) => sub.setName('view').setDescription('View current server settings.'))
    .addSubcommand((sub) =>
      sub
        .setName('dj-role')
        .setDescription('Set or clear the DJ role allowed to use destructive controls.')
        .addRoleOption((opt) => opt.setName('role').setDescription('Role to set as DJ (omit to clear)')),
    )
    .addSubcommand((sub) =>
      sub
        .setName('volume')
        .setDescription('Set the default playback volume (0-100).')
        .addIntegerOption((opt) =>
          opt.setName('level').setDescription('Volume percentage').setMinValue(0).setMaxValue(100).setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('max-queue')
        .setDescription('Set the maximum queue size for this server.')
        .addIntegerOption((opt) =>
          opt
            .setName('size')
            .setDescription('Maximum number of tracks')
            .setMinValue(10)
            .setMaxValue(LIMITS.MAX_QUEUE_HARD_CAP)
            .setRequired(true),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('repeat')
        .setDescription('Set the default repeat mode for new sessions.')
        .addStringOption((opt) =>
          opt
            .setName('mode')
            .setDescription('Default repeat mode')
            .setRequired(true)
            .addChoices(
              { name: 'Off', value: 'off' },
              { name: 'Current Track', value: 'track' },
              { name: 'Entire Queue', value: 'queue' },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('autoplay')
        .setDescription('Set whether autoplay is enabled by default.')
        .addBooleanOption((opt) => opt.setName('enabled').setDescription('Enable autoplay by default').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('247')
        .setDescription('Enable or disable default 24/7 voice channel presence.')
        .addBooleanOption((opt) => opt.setName('enabled').setDescription('Enable 24/7 mode').setRequired(true))
        .addChannelOption((opt) =>
          opt
            .setName('channel')
            .setDescription('Voice channel to stay in')
            .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('announcement-channel')
        .setDescription('Set or clear the channel where player embeds are posted.')
        .addChannelOption((opt) =>
          opt
            .setName('channel')
            .setDescription('Text channel (omit to use command channel)')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('delete-old-player')
        .setDescription('Automatically delete previous player messages when a new track starts.')
        .addBooleanOption((opt) => opt.setName('enabled').setDescription('Delete old player messages').setRequired(true)),
    )
    .addSubcommand((sub) =>
      sub
        .setName('restrict-channels')
        .setDescription('Restrict music commands to a specific channel, toggle it, or clear all restrictions.')
        .addStringOption((opt) =>
          opt
            .setName('action')
            .setDescription('Add, remove, or clear channel restrictions')
            .setRequired(true)
            .addChoices(
              { name: 'Add Channel', value: 'add' },
              { name: 'Remove Channel', value: 'remove' },
              { name: 'Clear All Restrictions', value: 'clear' },
            ),
        )
        .addChannelOption((opt) =>
          opt
            .setName('channel')
            .setDescription('Text channel to add/remove')
            .addChannelTypes(ChannelType.GuildText),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('language')
        .setDescription('Set the server default language preference.')
        .addStringOption((opt) =>
          opt
            .setName('code')
            .setDescription('Language')
            .setRequired(true)
            .addChoices(...SUPPORTED_LANGUAGES.map((l) => ({ name: l.label, value: l.code }))),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName('appearance')
        .setDescription('Choose the default color theme for the player embed.')
        .addStringOption((opt) =>
          opt
            .setName('theme')
            .setDescription('Player appearance theme')
            .setRequired(true)
            .addChoices(
              { name: 'Midnight (Indigo)', value: 'midnight' },
              { name: 'Violet', value: 'violet' },
              { name: 'Emerald', value: 'emerald' },
              { name: 'Sunset', value: 'sunset' },
            ),
        ),
    )
    .addSubcommand((sub) => sub.setName('reset').setDescription('Reset all server music settings to defaults.')),
  category: 'config',
  accessLevel: 'admin',
  bypassChannelRestriction: true,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const sub = interaction.options.getSubcommand();
    const guildId = interaction.guildId;
    const existing = await ctx.db.guildSettings.getOrCreate(guildId);

    const applyAndSync = async (updated: typeof existing, message: string) => {
      const player = ctx.music.get(guildId);
      if (player) player.updateConfig(updated);
      await interaction.reply({
        embeds: [buildInfoEmbed(message, 'success', updated.playerTheme)],
      });
    };

    switch (sub) {
      case 'view':
        await interaction.reply({ embeds: [buildSettingsEmbed(existing)] });
        return;

      case 'dj-role': {
        const role = interaction.options.getRole('role');
        const updated = await ctx.db.guildSettings.update(guildId, { djRoleId: role?.id ?? null });
        await applyAndSync(
          updated,
          role ? `DJ role set to <@&${role.id}>.` : 'Cleared DJ role requirement. Everyone in the voice channel can use DJ controls.',
        );
        return;
      }

      case 'volume': {
        const level = interaction.options.getInteger('level', true);
        const updated = await ctx.db.guildSettings.update(guildId, { defaultVolume: level });
        await applyAndSync(updated, `Default volume set to **${level}%**.`);
        return;
      }

      case 'max-queue': {
        const size = interaction.options.getInteger('size', true);
        const updated = await ctx.db.guildSettings.update(guildId, { maxQueueSize: size });
        await applyAndSync(updated, `Maximum queue size set to **${size}** tracks.`);
        return;
      }

      case 'repeat': {
        const mode = interaction.options.getString('mode', true) as LoopMode;
        const updated = await ctx.db.guildSettings.update(guildId, { defaultRepeatMode: mode });
        await applyAndSync(updated, `Default repeat mode set to **${mode.toUpperCase()}**.`);
        return;
      }

      case 'autoplay': {
        const enabled = interaction.options.getBoolean('enabled', true);
        const updated = await ctx.db.guildSettings.update(guildId, { defaultAutoplay: enabled });
        await applyAndSync(updated, `Default autoplay is now **${enabled ? 'enabled' : 'disabled'}**.`);
        return;
      }

      case '247': {
        const enabled = interaction.options.getBoolean('enabled', true);
        const channel = interaction.options.getChannel('channel');
        const updated = await ctx.db.guildSettings.update(guildId, {
          mode247: enabled,
          mode247ChannelId: enabled ? channel?.id ?? interaction.member.voice.channelId ?? existing.mode247ChannelId : null,
          mode247TextChannelId: enabled ? interaction.channelId : null,
        });
        await applyAndSync(
          updated,
          enabled
            ? `24/7 mode **enabled**${updated.mode247ChannelId ? ` for <#${updated.mode247ChannelId}>` : ''}.`
            : '24/7 mode **disabled**.',
        );
        return;
      }

      case 'announcement-channel': {
        const channel = interaction.options.getChannel('channel');
        const updated = await ctx.db.guildSettings.update(guildId, {
          announcementChannelId: channel?.id ?? null,
        });
        await applyAndSync(
          updated,
          channel ? `Music player embeds will be posted in <#${channel.id}>.` : 'Cleared announcement channel override.',
        );
        return;
      }

      case 'delete-old-player': {
        const enabled = interaction.options.getBoolean('enabled', true);
        const updated = await ctx.db.guildSettings.update(guildId, { deleteOldPlayer: enabled });
        await applyAndSync(
          updated,
          enabled ? 'Old player messages will be deleted when a new track starts.' : 'Old player messages will be kept in chat.',
        );
        return;
      }

      case 'restrict-channels': {
        const action = interaction.options.getString('action', true);
        const channel = interaction.options.getChannel('channel');
        let nextIds = [...existing.restrictedChannelIds];

        if (action === 'clear') {
          nextIds = [];
        } else if (!channel) {
          await interaction.reply({
            embeds: [buildInfoEmbed('Please specify a `channel` when adding or removing restrictions.', 'warning', existing.playerTheme)],
          });
          return;
        } else if (action === 'add' && !nextIds.includes(channel.id)) {
          nextIds.push(channel.id);
        } else if (action === 'remove') {
          nextIds = nextIds.filter((id) => id !== channel.id);
        }

        const updated = await ctx.db.guildSettings.update(guildId, { restrictedChannelIds: nextIds });
        await applyAndSync(
          updated,
          nextIds.length > 0
            ? `Music commands restricted to: ${nextIds.map((id) => `<#${id}>`).join(', ')}.`
            : 'Removed all channel restrictions.',
        );
        return;
      }

      case 'language': {
        const code = interaction.options.getString('code', true);
        const updated = await ctx.db.guildSettings.update(guildId, { language: code });
        await applyAndSync(updated, `Server language set to **${code.toUpperCase()}**.`);
        return;
      }

      case 'appearance': {
        const theme = interaction.options.getString('theme', true) as PlayerTheme;
        const updated = await ctx.db.guildSettings.update(guildId, { playerTheme: theme });
        await applyAndSync(updated, `Player appearance theme updated to **${theme}**.`);
        return;
      }

      case 'reset': {
        const reset = await ctx.db.guildSettings.reset(guildId);
        await applyAndSync(reset, 'All server music settings have been reset to defaults.');
        return;
      }
    }
  },
};
