import { Events } from 'discord.js';
import type { BotContext } from '../types/commands.js';

export function registerGuildEvents(ctx: BotContext): void {
  ctx.client.on(Events.GuildDelete, (guild) => {
    if (ctx.music.has(guild.id)) {
      ctx.logger.info({ guildId: guild.id }, 'Removed from guild; cleaning up player session');
      ctx.music.destroy(guild.id);
    }
    ctx.db.guildSettings.invalidate(guild.id);
  });
}
