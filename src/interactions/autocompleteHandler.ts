import type { AutocompleteInteraction } from 'discord.js';
import type { BotContext, SlashCommand } from '../types/commands.js';

export async function handleAutocomplete(
  interaction: AutocompleteInteraction,
  ctx: BotContext,
  commandMap: ReadonlyMap<string, SlashCommand>,
): Promise<void> {
  const command = commandMap.get(interaction.commandName);
  if (!command?.autocomplete) return;

  try {
    await command.autocomplete(interaction, ctx);
  } catch (err) {
    ctx.logger.debug({ err, command: interaction.commandName }, 'Autocomplete handler failed');
    try {
      await interaction.respond([]);
    } catch {
      // ignore expired autocomplete
    }
  }
}
