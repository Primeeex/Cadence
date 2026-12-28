import { REST, Routes } from 'discord.js';
import { loadDeployEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { ALL_COMMANDS } from './commands/index.js';

async function deployCommands(): Promise<void> {
  const env = loadDeployEnv();
  const logger = createLogger(env.LOG_LEVEL, env.NODE_ENV);
  const isGlobal = process.argv.includes('--global');
  const shouldClear = process.argv.includes('--clear');

  const rest = new REST({ version: '10' }).setToken(env.DISCORD_TOKEN);
  const body = shouldClear ? [] : ALL_COMMANDS.map((cmd) => cmd.data.toJSON());

  if (!isGlobal && env.DISCORD_DEV_GUILD_ID) {
    logger.info(
      { guildId: env.DISCORD_DEV_GUILD_ID, count: body.length, clear: shouldClear },
      'Deploying slash commands to development guild',
    );
    await rest.put(
      Routes.applicationGuildCommands(env.DISCORD_CLIENT_ID, env.DISCORD_DEV_GUILD_ID),
      { body },
    );
    logger.info('Guild slash commands deployed successfully');
    return;
  }

  logger.info(
    { count: body.length, clear: shouldClear },
    'Deploying slash commands globally (may take up to 1 hour to propagate)',
  );
  await rest.put(Routes.applicationCommands(env.DISCORD_CLIENT_ID), { body });
  logger.info('Global slash commands deployed successfully');
}

deployCommands().catch((err) => {
  console.error('Failed to deploy slash commands:', err);
  process.exit(1);
});
