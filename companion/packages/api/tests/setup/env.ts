process.env.NODE_ENV = 'test';
process.env.MONGODB_URL ??= `mongodb://127.0.0.1:27017/inge-api-vitest-${process.pid}`;
process.env.BETTER_AUTH_URL = 'http://127.0.0.1:9002';
process.env.BETTER_AUTH_SECRET = 'test-' + crypto.randomUUID();
