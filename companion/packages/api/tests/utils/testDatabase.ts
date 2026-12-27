import mongoose from 'mongoose';
import { config } from '@internetderdinge/api';

const localMongoUrlPattern = /^mongodb:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?\//;
const testDatabasePattern = /(?:test|vitest|e2e|integration)/i;

export const assertSafeTestDatabaseUrl = ({
  env,
  url,
  allowNonLocal = false,
}: {
  env: string;
  url: string;
  allowNonLocal?: boolean;
}) => {
  if (env !== 'test') {
    throw new Error(`Refusing to run database tests when NODE_ENV is "${env}".`);
  }

  if (!testDatabasePattern.test(url)) {
    throw new Error(`Refusing to drop MongoDB because the database URL does not look test-only: ${url}`);
  }

  if (!localMongoUrlPattern.test(url) && !allowNonLocal) {
    throw new Error(
      'Refusing to drop a non-local MongoDB database. Set ALLOW_NON_LOCAL_TEST_MONGODB=1 only for a dedicated test database.',
    );
  }
};

const assertSafeTestDatabase = () => {
  assertSafeTestDatabaseUrl({
    env: config.env,
    url: config.mongoose.url,
    allowNonLocal: process.env.ALLOW_NON_LOCAL_TEST_MONGODB === '1',
  });
};

export const connectToEmptyTestDatabase = async () => {
  assertSafeTestDatabase();

  if (mongoose.connection.readyState === 0) {
    await mongoose.connect(config.mongoose.url, config.mongoose.options);
  }

  await mongoose.connection.dropDatabase();
};

export const resetTestDatabase = async () => {
  assertSafeTestDatabase();

  if (mongoose.connection.readyState !== 1) {
    await mongoose.connect(config.mongoose.url, config.mongoose.options);
  }

  await mongoose.connection.dropDatabase();
};

export const disconnectFromTestDatabase = async () => {
  if (mongoose.connection.readyState === 1) {
    assertSafeTestDatabase();
    await mongoose.connection.dropDatabase();
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
};
