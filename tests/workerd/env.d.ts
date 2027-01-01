// Tells `cloudflare:workers` which Worker the tests run.
declare namespace Cloudflare {
  type BackendModule = typeof import('../../src/backend/hosts/cloudflare/worker');

  interface GlobalProps {
    readonly mainModule: BackendModule;
  }
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type -- merges with Cloudflare's own interface
  interface Env extends Readonly<import('../../src/backend/hosts/cloudflare/worker').Env> {}
}
