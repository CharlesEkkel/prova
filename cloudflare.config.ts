// How the app runs on Cloudflare Workers. The adapter reads this for the build, and `vite preview`
// runs the built Worker in Cloudflare's local runtime. Deployment itself arrives with #27.
import { defineConfig } from 'cf/config';

export default defineConfig({
  worker: {
    name: 'prova',
    compatibilityDate: '2026-12-01',
  },
});
