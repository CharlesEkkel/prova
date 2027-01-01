import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'resolver',
          include: ['src/lib/**/*.test.ts', 'scripts/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // The backend on its Node host: a database in memory for each test.
        test: {
          name: 'backend',
          include: ['tests/backend/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // The same backend on its Cloudflare host, inside Cloudflare's own runtime.
        plugins: [
          cloudflareTest({
            wrangler: { configPath: './src/backend/hosts/cloudflare/wrangler.jsonc' },
            miniflare: { bindings: { OWNER_EMAILS: 'owner@example.test' } },
          }),
        ],
        test: {
          name: 'workerd',
          include: ['tests/workerd/**/*.test.ts'],
        },
      },
    ],
  },
});
