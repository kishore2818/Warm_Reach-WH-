import { createApp } from './app';
import { env } from './config/env';
import { seedDatabase } from './config/seedData';
import { runReservationExpiryJob } from './jobs/expireReservations';
import { logger } from './utils/logger';

async function main() {
  if (env.USE_IN_MEMORY_DB === 'true') {
    const res = await seedDatabase();
    if (res.seeded) {
      logger.info('In-memory transactional database seeded with demo data');
    }
  }

  const app = createApp();
  app.listen(env.PORT, () => {
    logger.info(`WarmReach API listening on http://localhost:${env.PORT}`);
  });

  // Periodic local reservation expiry cleanup every 60s (mirrors EventBridge rule)
  setInterval(() => {
    runReservationExpiryJob().catch((err) =>
      logger.warn('Local expiry job error', { error: err.message })
    );
  }, 60 * 1000);
}

main().catch((err) => {
  logger.error('Failed to start server', { error: err.message });
  process.exit(1);
});
