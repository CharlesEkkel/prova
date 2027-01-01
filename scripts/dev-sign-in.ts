// Signing in without Google, for local development only: /dev/sign-in?email=someone@example.test
// signs that person in, making them a new Singer the first time. It is a part of Vite's dev server and
// not of the app, so no build, and no deployment, has it.
import type { Plugin } from 'vite';

const path = '/dev/sign-in';

export const devSignIn = (): Plugin => ({
  name: 'prova-dev-sign-in',
  configureServer: (server) => {
    // Set by scripts/dev.mjs, which also starts the backend there.
    const origin = process.env['PROVA_DEV_BACKEND'];
    if (origin === undefined) return;
    server.config.logger.info(`  Sign in without Google: ${path}?email=you@example.test`);
    server.middlewares.use(path, (request, response) => {
      const query = new URL(request.url ?? '/', 'http://localhost').searchParams;
      const email = query.get('email') ?? 'singer@example.test';
      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- it is that module
      const session = server.ssrLoadModule('/scripts/dev-session.ts') as Promise<
        typeof import('./dev-session')
      >;
      session
        .then(({ signIn }) => signIn(origin, email, query.get('name')))
        .then(
          (cookie) => {
            response.writeHead(303, { location: '/', 'set-cookie': cookie }).end();
          },
          (cause: unknown) => {
            response.writeHead(502).end(`The backend did not sign ${email} in: ${String(cause)}`);
          },
        );
    });
  },
});
