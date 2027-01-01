// How the app runs on Cloudflare Workers. The adapter reads this for the build, and `vite preview`
// runs the built Worker in Cloudflare's local runtime. scripts/deploy.ts deploys it.
import { bindings, defineConfig } from 'cf/config';

// The choir's own domain, which only a deployment has.
const domain = process.env['APP_DOMAIN'];

export default defineConfig({
  worker: {
    name: 'prova',
    compatibilityDate: '2026-12-01',
    domains: domain === undefined ? [] : [domain],
    // The domain is the only way in: Google sends people back to that one address.
    workersDev: false,
    previewUrls: false,
    // Google's one-time codes are in a query, so addresses are logged without theirs.
    observability: { enabled: true, redactQueryString: true },
    env: {
      // The choir's rules, data and files: see src/backend/hosts/cloudflare/wrangler.jsonc.
      BACKEND: bindings.worker({ worker: 'prova-backend' }),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
    },
  },
});
