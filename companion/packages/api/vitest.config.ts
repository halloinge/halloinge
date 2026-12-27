import { replacement } from './src/auth/shared-resolver.mjs';
import { defineConfig } from 'vitest/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [
    {
      name: 'shared-identity',
      enforce: 'pre',
      resolveId(id, importer) {
        const file = replacement(id, importer);
        if (file) return path.resolve(dirname, 'src/auth', file + '.ts');
      },
    },
  ],
  resolve: {
    alias: [
      {
        find: /^@internetderdinge\/api$/,
        replacement: path.resolve(dirname, '../../node_modules/@internetderdinge/api/src/index.ts'),
      },
    ],
  },
  test: {
    include: ['tests/**/*.test.ts'],
    setupFiles: ['tests/setup/env.ts'],
    environment: 'node',
    hookTimeout: 30000,
    restoreMocks: true,
    reporters: process.env.CI ? ['default', 'junit'] : ['default'],
    outputFile: process.env.CI ? { junit: 'test-results/vitest-junit.xml' } : undefined,
  },
});
