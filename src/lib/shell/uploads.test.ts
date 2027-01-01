// The server's half of an upload, and serving a file, with a stand-in for where files are kept.
import { Effect, Layer, Result } from 'effect';
import { describe, expect, it } from 'vitest';
import type { Uploads } from '../../backend/client';
import { Invalid, NotAllowed, NotFound, type Refusal } from '../../backend/refusals';
import { trackUploadPath, scoreUploadPath } from '../core/paths';
import { pieceIdOf } from '../core/pieces';
import { trackIdOf } from '../core/practice-tracks';
import { trackMessages } from '../core/track-problems';
import { Backend, StoredFiles, type Services } from './backend';
import { serveStoredFile } from './serve-file';
import { receiveUpload, uploadMessage } from './uploads';

const id = '00000000-0000-4000-8000-000000000001';
const piece = pieceIdOf(id);
const track = trackIdOf(id);
if (piece === null || track === null) throw new Error('the test ids are not ids');

type Kept = { readonly kind: string; readonly about: Uploads[keyof Uploads] };

/** Services that keep what is uploaded, and answer `openFile` and `uploadLimits` as told. */
const standIn = (options: {
  readonly kept?: Kept[];
  readonly openFile?: (typeof StoredFiles.Service)['openFile'];
}): Layer.Layer<Services> =>
  Layer.merge(
    Layer.succeed(StoredFiles, {
      upload: (kind, about) =>
        Effect.sync(() => {
          options.kept?.push({ kind, about });
          return 'new-id';
        }),
      openFile: options.openFile ?? (() => Effect.fail(new NotFound({ what: 'Practice Track' }))),
    }),
    Layer.succeed(Backend, {
      // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the only method these tests call
      call: (() =>
        Effect.succeed({
          trackMiB: 7,
          scoreMiB: 30,
        })) as unknown as (typeof Backend.Service)['call'],
    }),
  );

const send = async (path: string, headers: Readonly<Record<string, string>>) => {
  const kept: Kept[] = [];
  const url = new URL(path, 'https://prova.test');
  const request = new Request(url, { method: 'POST', headers, body: 'abc' });
  const outcome = await Effect.runPromise(
    receiveUpload(piece, url.searchParams, request).pipe(
      Effect.result,
      Effect.provide(standIn({ kept })),
    ),
  );
  return { kept, refusal: Result.isFailure(outcome) ? outcome.failure : null };
};

describe('receiving an upload', () => {
  const headers = { 'content-type': 'audio/mpeg', 'content-length': '3' };

  it('reads a Practice Track from the address the browser posts it to', async () => {
    const path = trackUploadPath(piece, {
      voicePartId: 'alto',
      kind: 'part-only',
      label: 'slow & soft',
      seconds: 61,
    });

    expect((await send(path, headers)).kept).toEqual([
      {
        kind: 'practice-track',
        about: {
          piece,
          voicePart: 'alto',
          kind: 'part-only',
          label: 'slow & soft',
          durationSeconds: 61,
          contentType: 'audio/mpeg',
          size: 3,
        },
      },
    ]);
  });

  it('reads a Combined Track of unknown length, and a Score', async () => {
    const combined = trackUploadPath(piece, {
      voicePartId: null,
      kind: null,
      label: '',
      seconds: null,
    });
    const score = scoreUploadPath(piece, { label: 'Full', makeChoirScore: true });

    expect((await send(combined, headers)).kept[0]?.about).toMatchObject({
      voicePart: null,
      kind: null,
      durationSeconds: null,
    });
    expect((await send(score, headers)).kept[0]).toMatchObject({
      kind: 'score',
      about: { label: 'Full', makeChoirScore: true },
    });
  });

  it('stores nothing when the address or the size makes no sense', async () => {
    const good = scoreUploadPath(piece, { label: 'Full', makeChoirScore: false });

    expect(await send('/?upload=video&label=x', headers)).toEqual({
      kept: [],
      refusal: new Invalid({ rule: 'input' }),
    });
    expect((await send(good, { 'content-type': 'application/pdf' })).kept).toEqual([]);
  });
});

describe('the message for a refused upload', () => {
  const messageFor = (upload: string, refusal: Refusal) =>
    Effect.runPromise(
      uploadMessage(new URLSearchParams({ upload }), refusal).pipe(Effect.provide(standIn({}))),
    );

  it('names the limit this deployment has set for that kind of file', async () => {
    const tooLarge = new Invalid({ rule: 'too-large' });
    expect(await messageFor('practice-track', tooLarge)).toContain('over 7 MB');
    expect(await messageFor('score', tooLarge)).toContain('over 30 MB');
  });

  it('is the usual one for anything else', async () => {
    expect(await messageFor('practice-track', new NotAllowed({ needs: 'append' }))).toBe(
      trackMessages['not-allowed'],
    );
  });
});

describe('serving a stored file', () => {
  const serve = (openFile: (typeof StoredFiles.Service)['openFile'], range?: string) =>
    serveStoredFile(
      standIn({ openFile }),
      { kind: 'practice-track', piece, id: track },
      new Request('https://prova.test', range === undefined ? {} : { headers: { range } }),
      { missing: 'missing', unavailable: 'unavailable' },
    );

  it('answers part of a file as a part', async () => {
    const response = await serve(
      () =>
        Effect.succeed({
          body: new Blob(['cd']).stream(),
          contentType: 'audio/mpeg',
          size: 10,
          range: { start: 2, end: 3 },
          etag: '"e"',
        }),
      'bytes=2-3',
    );

    expect(response.status).toBe(206);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      'content-range': 'bytes 2-3/10',
      'content-length': '2',
    });
  });

  it('tells a range outside the file from a missing file and a failure', async () => {
    const outside = await serve(() => Effect.fail(new Invalid({ rule: 'range' })), 'bytes=99-');
    expect(outside.status).toBe(416);
    await expect(
      serve(() => Effect.fail(new NotFound({ what: 'Practice Track' }))),
    ).rejects.toMatchObject({ status: 404 });
    await expect(serve(() => Effect.fail(new NotAllowed({ needs: 'read' })))).rejects.toMatchObject(
      { status: 503 },
    );
  });
});
