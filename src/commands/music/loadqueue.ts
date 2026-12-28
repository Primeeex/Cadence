import { SlashCommandBuilder } from 'discord.js';
import type { SlashCommand } from '../../types/commands.js';
import type { RequesterInfo } from '../../types/music.js';
import { MusicQueue } from '../../music/queue.js';
import { buildInfoEmbed } from '../../embeds/index.js';
import { BotError, ErrorCode } from '../../utils/errors.js';

export const loadQueueCommand: SlashCommand = {
  data: new SlashCommandBuilder()
    .setName('loadqueue')
    .setDescription('Load a previously saved server queue.')
    .addStringOption((opt) =>
      opt
        .setName('name')
        .setDescription('Name of the saved queue')
        .setRequired(true)
        .setAutocomplete(true)
        .setMaxLength(40),
    )
    .addBooleanOption((opt) =>
      opt.setName('replace').setDescription('Replace the current upcoming queue instead of appending').setRequired(false),
    ),
  category: 'queue',
  accessLevel: 'voice',
  requiresVoice: true,
  cooldownMs: 4_000,
  async execute(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const name = interaction.options.getString('name', true).trim();
    const replace = interaction.options.getBoolean('replace') ?? false;
    const voiceChannel = interaction.member.voice.channel;
    if (!voiceChannel) {
      throw new BotError(ErrorCode.NOT_IN_VOICE, 'Join a voice channel first.');
    }

    await interaction.deferReply();
    const saved = await ctx.db.savedQueues.findByName(interaction.guildId, name);
    if (!saved || saved.tracks.length === 0) {
      throw new BotError(ErrorCode.EMPTY_RESULTS, `No saved queue named **\`${name}\`** was found.`);
    }

    const requester: RequesterInfo = {
      id: interaction.user.id,
      tag: interaction.user.tag,
      displayName: interaction.member.displayName,
      avatarUrl: interaction.user.displayAvatarURL(),
    };

    const player = await ctx.music.getOrCreate(interaction.guildId);
    if (interaction.channel?.isSendable()) {
      player.setTextChannel(interaction.channel);
    }
    await player.connect(voiceChannel);

    if (replace) {
      player.queue.clearUpcoming();
    }

    const hydrated = MusicQueue.hydrateTracks(saved.tracks, requester);
    const wasIdle = !player.queue.current;
    const { added, skipped } = player.queue.addMany(hydrated);

    if (wasIdle && added > 0) {
      await player.playTrack();
    }

    await interaction.editReply({
      embeds: [
        buildInfoEmbed(
          `Loaded **${added}** tracks from saved queue **\`${saved.name}\`**${skipped > 0 ? ` (*${skipped} skipped due to queue limit*)` : ''}.`,
          'success',
          player.config.playerTheme,
        ),
      ],
    });
  },
  async autocomplete(interaction, ctx) {
    if (!interaction.inCachedGuild()) return;
    const focused = interaction.options.getFocused().toLowerCase();
    const queues = await ctx.db.savedQueues.list(interaction.guildId);
    const matches = queues
      .filter((q) => q.name.includes(focused))
      .slice(0, 25)
      .map((q) => ({ name: `${q.name} (${q.trackCount} tracks)`, value: q.name }));
    await interaction.respond(matches);
  },
};
