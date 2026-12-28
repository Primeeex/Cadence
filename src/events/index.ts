import type { BotContext, SlashCommand } from '../types/commands.js';
import { registerGuildEvents } from './guildDelete.js';
import { registerInteractionEvent } from './interactionCreate.js';
import { registerReadyEvent } from './ready.js';
import { registerVoiceStateEvent } from './voiceStateUpdate.js';

export function registerAllEvents(
  ctx: BotContext,
  commandMap: ReadonlyMap<string, SlashCommand>,
): void {
  registerReadyEvent(ctx);
  registerInteractionEvent(ctx, commandMap);
  registerVoiceStateEvent(ctx);
  registerGuildEvents(ctx);
}
