import { Events } from 'discord.js';
import type { BotContext, SlashCommand } from '../types/commands.js';
import { handleAutocomplete } from '../interactions/autocompleteHandler.js';
import { handleButtonInteraction } from '../interactions/buttonHandler.js';
import { handleChatCommand } from '../interactions/commandHandler.js';
import { handleSelectInteraction } from '../interactions/selectHandler.js';

export function registerInteractionEvent(
  ctx: BotContext,
  commandMap: ReadonlyMap<string, SlashCommand>,
): void {
  ctx.client.on(Events.InteractionCreate, async (interaction) => {
    if (interaction.isChatInputCommand()) {
      await handleChatCommand(interaction, ctx, commandMap);
      return;
    }
    if (interaction.isButton()) {
      await handleButtonInteraction(interaction, ctx);
      return;
    }
    if (interaction.isStringSelectMenu()) {
      await handleSelectInteraction(interaction, ctx);
      return;
    }
    if (interaction.isAutocomplete()) {
      await handleAutocomplete(interaction, ctx, commandMap);
    }
  });
}
