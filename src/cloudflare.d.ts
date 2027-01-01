// What src/lib/shell/hosts/cloudflare.ts reads from Cloudflare. The full types would replace the
// browser's own across the app, so only this is declared; the module says what is bound.
declare module 'cloudflare:workers' {
  export const env: unknown;
}
