// Shell: serves a stored file at an address that never changes. Only a signed-in Singer with `read`
// gets it (the gate turns everyone else away, and the backend decides again). `Range` is honoured, so
// seeking works. The browser may keep it for the app's usual hour. See ADR 0003.
import { error } from '@sveltejs/kit';
import { Effect, Result, type Layer } from 'effect';
import type { FileOf } from '../../backend/client';
import { privateCacheControl } from '../core/cache';
import { StoredFiles, type Services } from './backend';

/**
 * The file, or the part of it the request's `Range` asks for. `missing` and `unavailable` are what
 * the Singer is told when it is not there or could not be loaded.
 */
export const serveStoredFile = async (
  services: Layer.Layer<Services>,
  file: FileOf,
  request: Request,
  messages: { readonly missing: string; readonly unavailable: string },
): Promise<Response> => {
  const outcome = await Effect.runPromise(
    Effect.flatMap(StoredFiles, ({ openFile }) =>
      openFile(file, request.headers.get('range')),
    ).pipe(Effect.result, Effect.provide(services)),
  );
  if (Result.isFailure(outcome)) {
    const { failure } = outcome;
    if (failure._tag === 'NotFound') error(404, messages.missing);
    if (failure._tag === 'Invalid' && failure.rule === 'range') {
      return new Response(null, { status: 416 });
    }
    error(503, messages.unavailable);
  }

  const { body, contentType, size, range, etag } = outcome.success;
  const length = range === null ? size : range.end - range.start + 1;
  const headers = {
    'content-type': contentType,
    'content-length': length.toString(),
    'accept-ranges': 'bytes',
    'cache-control': privateCacheControl,
    etag,
  };
  return range === null
    ? new Response(body, { headers })
    : new Response(body, {
        status: 206,
        headers: {
          ...headers,
          'content-range': `bytes ${range.start.toString()}-${range.end.toString()}/${size.toString()}`,
        },
      });
};
