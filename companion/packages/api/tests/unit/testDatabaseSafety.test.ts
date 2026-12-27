import { describe, expect, it } from 'vitest';
import { assertSafeTestDatabaseUrl } from '../utils/testDatabase.js';

describe('test database safety', () => {
  it('allows local test databases', () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        env: 'test',
        url: 'mongodb://127.0.0.1:27017/inge-api-vitest-123-test',
      }),
    ).not.toThrow();
  });

  it('refuses to run outside NODE_ENV=test', () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        env: 'production',
        url: 'mongodb://127.0.0.1:27017/inge-api-vitest-123-test',
      }),
    ).toThrow('NODE_ENV is "production"');
  });

  it('refuses local database names that do not look test-only', () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        env: 'test',
        url: 'mongodb://127.0.0.1:27017/inge',
      }),
    ).toThrow('does not look test-only');
  });

  it('refuses non-local databases unless explicitly allowed', () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        env: 'test',
        url: 'mongodb+srv://cluster.example.com/inge-api-vitest-123-test',
      }),
    ).toThrow('non-local MongoDB');
  });

  it('allows non-local databases only with the explicit override', () => {
    expect(() =>
      assertSafeTestDatabaseUrl({
        env: 'test',
        url: 'mongodb+srv://cluster.example.com/inge-api-vitest-123-test',
        allowNonLocal: true,
      }),
    ).not.toThrow();
  });
});
