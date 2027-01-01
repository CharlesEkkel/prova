import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

// Contract tests read the Supabase variables from `.env` (written by `just env`); real environment
// variables win, which is how CI passes them.
const supabaseEnv = loadEnv('test', process.cwd(), ['PUBLIC_SUPABASE_', 'SUPABASE_']);

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'resolver',
          include: ['src/lib/core/**/*.test.ts'],
          environment: 'node',
        },
      },
      {
        // The new backend (#71) on its Node host: a database in memory for each test, no Docker.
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
      {
        test: {
          name: 'contract',
          include: ['tests/contract/**/*.test.ts'],
          environment: 'node',
          testTimeout: 20_000,
          env: supabaseEnv,
        },
      },
      {
        // Tests that need the whole database to themselves, so they run after the contract project.
        test: {
          name: 'contract-exclusive',
          include: ['tests/contract-exclusive/**/*.test.ts'],
          environment: 'node',
          testTimeout: 60_000,
          env: supabaseEnv,
        },
      },
    ],
  },
});
