import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/authRoutes';
import donationRoutes from './routes/donationRoutes';
import centerInventoryRoutes from './routes/centerInventoryRoutes';
import shelterRequirementRoutes from './routes/shelterRequirementRoutes';
import taskDeliveryRoutes from './routes/taskDeliveryRoutes';
import matchingRoutes from './routes/matchingRoutes';
import adminAnalyticsRoutes from './routes/adminAnalyticsRoutes';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(','),
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  const limiter = rateLimit({
    windowMs: 60 * 1000,
    max: 300,
    standardHeaders: true,
    legacyHeaders: false,
  });
  app.use('/api', limiter);

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'warmreach-api',
      dbMode: env.USE_IN_MEMORY_DB === 'true' ? 'in-memory-transactional' : 'dynamodb',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/v1', authRoutes);
  app.use('/api/v1', donationRoutes);
  app.use('/api/v1', centerInventoryRoutes);
  app.use('/api/v1', shelterRequirementRoutes);
  app.use('/api/v1', taskDeliveryRoutes);
  app.use('/api/v1', matchingRoutes);
  app.use('/api/v1', adminAnalyticsRoutes);

  app.use(errorHandler);
  return app;
}
