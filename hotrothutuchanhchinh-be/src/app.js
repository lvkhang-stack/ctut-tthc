import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import config from './config/index.js';
import routes from './routes/index.js';
import { errorHandler } from './shared/middlewares/errorHandler.js';
import { requestLogger } from './shared/middlewares/requestLogger.js';

const isOriginAllowed = (origin) => {
  if (!origin) return true;
  if (config.clientUrls.includes(origin)) return true;
  if (config.corsAllowVercelPreviews) {
    try {
      const host = new URL(origin).hostname.toLowerCase();
      if (!host.endsWith('.vercel.app')) return false;
      if (config.corsVercelProjectPrefix) {
        return host.startsWith(config.corsVercelProjectPrefix);
      }
      return config.nodeEnv !== 'production';
    } catch {
      return false;
    }
  }
  return false;
};

export const createApp = () => {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin: (origin, callback) => {
        if (isOriginAllowed(origin)) callback(null, true);
        else callback(new Error(`CORS blocked: ${origin}`));
      },
      credentials: true,
      exposedHeaders: ['Content-Disposition', 'X-Download-Filename', 'X-Included-Count'],
    }),
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(requestLogger);

  app.use('/api/v1', routes);

  app.use(errorHandler);

  return app;
};
