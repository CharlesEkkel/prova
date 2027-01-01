// How the app runs on Cloudflare Workers. The adapter reads this for the build, and `vite preview`
// runs the built Worker in Cloudflare's local runtime. Deployment itself arrives with #27.
import { bindings, defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'prova',
    compatibilityDate: '2026-12-01',
    env: {
      // The choir's rules, data and files: see src/backend/hosts/cloudflare/wrangler.jsonc.
      BACKEND: bindings.worker({ worker: 'prova-backend' }),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
    },
  },
});
