import serverless from 'serverless-http';
import { createApp } from './app';
import { runReservationExpiryJob } from './jobs/expireReservations';
import { logger } from './utils/logger';

const app = createApp();
const apiHandler = serverless(app);

export async function handler(event: any, context: any) {
  // Handle EventBridge scheduled reservation cleanup invocation
  if (event?.source === 'aws.events' || event?.job === 'expireReservations') {
    logger.info('Running scheduled reservation expiry job');
    const result = await runReservationExpiryJob();
    return { statusCode: 200, body: JSON.stringify(result) };
  }

  return apiHandler(event, context);
}
