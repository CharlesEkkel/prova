// Shell: what the app needs from wherever it runs. To run it somewhere else, write another module in
// hosts/ and name it here. See ADR 0005.
import type { BackendRpc } from '../../backend/client';
import type { GoogleClient } from './google';
import { cloudflare } from './hosts/cloudflare';

export type Host = {
  readonly backend: BackendRpc;
  /** The choir's OAuth client at Google. */
  readonly google: () => GoogleClient;
};

export const host: Host = cloudflare;
