// Every request: open the backend's services as whoever holds the session cookie, work out how far
// through sign-in the person is, and let the gate decide before any page renders.
import { error, redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { accessUnknown, resolveGate, signedOut } from './lib/core/gate';
import { servicesFor } from './lib/shell/backend';
import { colourThemeFor } from './lib/shell/colour-theme';
import { host } from './lib/shell/host';
import { valueOrNull } from './lib/shell/run';
import { sessionCookie, setSessionCookie } from './lib/shell/session-cookie';
import { loadVisitor } from './lib/shell/visitor';

const isPageRequest = ({ method, headers }: Request): boolean =>
  method === 'GET' && headers.get('accept')?.includes('text/html') === true;

export const handle: Handle = async ({ event, resolve }) => {
  const token = event.cookies.get(sessionCookie) ?? null;
  const services = servicesFor(host.backend, token);
  const visitor =
    token === null ? signedOut : ((await valueOrNull(services, loadVisitor)) ?? accessUnknown);
  // `locals` is read-only in its type but SvelteKit expects it filled in here, once per request.
  Object.assign(event.locals, { services, visitor });

  const decision = resolveGate(visitor.stage, `${event.url.pathname}${event.url.search}`);
  if (decision.kind === 'redirect') redirect(303, decision.to);
  if (decision.kind === 'unavailable') {
    error(503, 'Prova cannot check your access right now. Try again in a moment.');
  }

  // The backend renews a session that is used; its cookie has to last as long.
  const isSignedIn = visitor.stage !== 'signed-out' && visitor.stage !== 'unknown';
  if (token !== null && isSignedIn && (event.isDataRequest || isPageRequest(event.request))) {
    setSessionCookie(event.cookies, token);
  }

  // The cookie keeps this to one question an hour; either way the theme is on <html> in the first
  // response, before any script runs.
  const colourTheme = await colourThemeFor(event.cookies, services);
  Object.assign(event.locals, { colourTheme });

  const response = await resolve(event, {
    transformPageChunk: ({ html }) => html.replace('%accent%', colourTheme),
    filterSerializedResponseHeaders: (name) => name === 'content-range',
  });
  // Pages differ per person and by the Colour Theme cookie, so a shared cache must never keep them.
  if (response.headers.get('content-type')?.includes('text/html') === true) {
    response.headers.set('cache-control', 'private');
  }
  return response;
};
