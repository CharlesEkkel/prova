// The app on Cloudflare Workers: the backend is another Worker, reached through the service binding
// that cloudflare.config.ts names, and the settings are this Worker's secrets.
import { env } from 'cloudflare:workers';
import { backendOver } from '../../../backend/http';
import type { Host } from '../host';

type Env = {
  readonly BACKEND: { readonly fetch: (request: Request) => Promise<Response> };
  readonly GOOGLE_CLIENT_ID: string;
  readonly GOOGLE_CLIENT_SECRET: string;
};

// eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- what cloudflare.config.ts binds
const bound = env as Env;

// Read when they are used: nothing is bound yet while the app is being built.
export const cloudflare: Host = {
  backend: backendOver((request) => bound.BACKEND.fetch(request)),
  google: () => ({ clientId: bound.GOOGLE_CLIENT_ID, clientSecret: bound.GOOGLE_CLIENT_SECRET }),
};
