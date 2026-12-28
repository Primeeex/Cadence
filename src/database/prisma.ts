import { PrismaClient } from '@prisma/client';
import type { AppLogger } from '../config/logger.js';

export function createPrismaClient(logger: AppLogger): PrismaClient {
  const client = new PrismaClient({
    log: [
      { level: 'warn', emit: 'event' },
      { level: 'error', emit: 'event' },
    ],
  });

  client.$on('warn', (e) => {
    logger.warn({ target: e.target }, e.message);
  });

  client.$on('error', (e) => {
    logger.error({ target: e.target }, e.message);
  });

  return client;
}
