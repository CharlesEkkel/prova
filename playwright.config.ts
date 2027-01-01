import { defineConfig } from '@playwright/test';
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { appOrigin, backendOrigin, ownerEmail } from './tests/e2e/origins';

// The tests have a backend of their own, apart from the one `pnpm dev` keeps.
const folder = resolve('.cloudflare/e2e');
// Each run starts with an empty choir. Worker processes load this file too, after it has started.
if (process.env['TEST_WORKER_INDEX'] === undefined) {
  rmSync(folder, { recursive: true, force: true });
}

const env = {
  CLOUDFLARE_DEV_REGISTRY_PATH: `${folder}/registry`,
  // Never used: the tests stop at Google's door. A .dev.vars file wins over these.
  GOOGLE_CLIENT_ID: 'e2e-client',
  GOOGLE_CLIENT_SECRET: 'e2e-secret',
};

// Two viewports because the layouts differ at the `lg` (1024 px) breakpoint.
export default defineConfig({
  testDir: 'tests/e2e',
  forbidOnly: Boolean(process.env['CI']),
  retries: process.env['CI'] ? 1 : 0,
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: appOrigin,
    // Without a sound device Chromium's audio clock can stand still, so a track would never end.
    launchOptions: { args: ['--disable-audio-output'] },
  },
  projects: [
    { name: 'phone', use: { viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', use: { viewport: { width: 1920, height: 1080 } } },
  ],
  webServer: [
    {
      command: [
        'pnpm exec wrangler dev --config src/backend/hosts/cloudflare/wrangler.jsonc',
        `--persist-to ${folder}/state --port ${new URL(backendOrigin).port}`,
        `--var OWNER_EMAILS:${ownerEmail}`,
      ].join(' '),
      port: Number(new URL(backendOrigin).port),
      env,
      reuseExistingServer: false,
      timeout: 60_000,
    },
    {
      command: `pnpm build && pnpm preview --port ${new URL(appOrigin).port}`,
      url: appOrigin,
      env,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
