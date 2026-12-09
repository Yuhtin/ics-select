import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    // Specs use the shared package from source, so they need no prior build.
    // Exact match only: subpath imports are left alone.
    alias: [
      {
        find: /^@ics-select\/shared$/,
        replacement: fileURLToPath(new URL('../../packages/shared/src/index.ts', import.meta.url)),
      },
    ],
  },
  test: {
    environment: 'node',
    include: ['lib/**/*.spec.ts'],
  },
});
