import { describe, expect, test, vi } from 'vitest';
import httpStatus from 'http-status';

vi.mock('mongoose', () => ({
  default: {
    Error: class MongooseError extends Error {},
  },
}));

vi.mock('@internetderdinge/api/src/config/config.ts', () => ({
  default: { env: 'test' },
}));

vi.mock('@internetderdinge/api/src/config/logger.ts', () => ({
  default: { error: () => {} },
}));

import { errorConverter } from '@internetderdinge/api/src/middlewares/error.ts';

describe('Smoke: error middleware (vitest)', () => {
  test('errorConverter preserves explicit statusCode', () => {
    const error: any = new Error('Any error');
    error.statusCode = httpStatus.UNAUTHORIZED;
    const next = vi.fn();

    errorConverter(error, {} as any, {} as any, next as any);

    expect(next).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: httpStatus.UNAUTHORIZED,
        message: 'Any error',
        isOperational: false,
      }),
    );
  });
});
