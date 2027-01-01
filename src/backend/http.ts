// How the app's server reaches the backend when it runs somewhere else: the three requests over
// `fetch`, which every host has. Cloudflare's own calls between Workers would save this file, but
// they do not work from `vite dev`.
import { parse, stringify } from 'devalue';
import type { BackendRpc } from './backend';
import type { Reply } from './dispatch';

/**
 * Carries what goes with a file's bytes, which have the body to themselves. An upload's holds the
 * session token, and Cloudflare's logs hide only a header with a word like `auth` in its name.
 */
export const detailsHeader = 'prova-auth-details';

// Header values are limited to ASCII, and labels are not.
const toHeader = (value: unknown): string => encodeURIComponent(stringify(value));
const fromHeader = (value: string | null): unknown =>
  value === null ? undefined : parse(decodeURIComponent(value));

/* eslint-disable @typescript-eslint/consistent-type-assertions -- both ends are this file, and the backend decodes every input itself */

const answer = (reply: Reply): Response => {
  const opened = reply.ok ? (reply.value as { readonly body?: unknown } | null | undefined) : null;
  if (opened?.body instanceof ReadableStream) {
    const { body, ...details } = opened;
    return new Response(body as ReadableStream<Uint8Array<ArrayBuffer>>, {
      headers: { [detailsHeader]: toHeader(details) },
    });
  }
  return new Response(stringify(reply));
};

/** Answers requests made by `backendOver` with `backend`. */
export const serveBackend =
  (backend: BackendRpc) =>
  async (request: Request): Promise<Response> => {
    const details = fromHeader(request.headers.get(detailsHeader));
    switch (new URL(request.url).pathname) {
      case '/ask':
        return answer(
          await backend.ask(...(parse(await request.text()) as Parameters<BackendRpc['ask']>)),
        );
      case '/open-file':
        return answer(
          await backend.openFile(
            ...(parse(await request.text()) as Parameters<BackendRpc['openFile']>),
          ),
        );
      case '/upload': {
        const [kind, token, input] = details as Parameters<BackendRpc['upload']>;
        const body = request.body ?? new Blob([]).stream();
        return answer(await backend.upload(kind, token, input, body));
      }
      default:
        return new Response(null, { status: 404 });
    }
  };

/** The backend behind `fetch`, such as a service binding's, which goes by the binding and not by `origin`. */
export const backendOver = (
  fetch: (request: Request) => Promise<Response>,
  origin = 'http://backend',
): BackendRpc => {
  const send = async (path: string, init: RequestInit): Promise<Reply> => {
    const response = await fetch(new Request(`${origin}${path}`, { method: 'POST', ...init }));
    if (!response.ok) throw new Error(`the backend answered ${response.status.toString()}`);
    const details = fromHeader(response.headers.get(detailsHeader));
    return details === undefined
      ? (parse(await response.text()) as Reply)
      : { ok: true, value: { ...(details as object), body: response.body } };
  };
  return {
    ask: (...request) => send('/ask', { body: stringify(request) }),
    openFile: (...request) => send('/open-file', { body: stringify(request) }),
    upload: (kind, token, input, body) =>
      send('/upload', {
        headers: { [detailsHeader]: toHeader([kind, token, input]) },
        body: body as ReadableStream<Uint8Array<ArrayBuffer>>,
        // Needed to send a stream; not in every host's types.
        ...{ duplex: 'half' },
      }),
  };
};
/* eslint-enable @typescript-eslint/consistent-type-assertions -- as above */
