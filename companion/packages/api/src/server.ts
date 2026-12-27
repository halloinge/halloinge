import { initializeAuth } from './auth/session.js';
import { prepareDirectory } from './auth/directory.js';
import { fileURLToPath } from 'url';
import { config, initI18n, initDeviceList, logger } from '@internetderdinge/api';
import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import app from './app.js';
import { deviceList } from '@halloinge/helpers';
import { startCostReconciler } from './telephony/telephony.service.js';

// Load environment variables
if (process.env?.NODE_ENV) {
  dotenv.config({ quiet: true, path: `.env.${process.env.NODE_ENV}` });
} else {
  dotenv.config({ quiet: true, path: '.env' });
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initI18n({ generatedPath: path.join(__dirname, './i18n/generated') });
initDeviceList({ list: deviceList });

// Connect to MongoDB and start server
mongoose
  .connect(config.mongoose.url, config.mongoose.options)
  .then(async () => {
    logger.info('Connected to MongoDB');
    await prepareDirectory();
    await initializeAuth();
    app.listen(config.env === 'test' ? { port: config.port, host: '127.0.0.1' } : { port: config.port }, () => {
      logger.info(`Listening to port ${config.port}`);
    });
    if (config.env !== 'test') startCostReconciler();
  })
  .catch(() => {
    logger.error('Database or identity service initialization failed');
    process.exit(1);
  });
