// The backend's Cloudflare host in Cloudflare's own runtime: the Durable Object, its transactions and
// R2. The rules are tested on the Node host (tests/backend); this proves the same backend runs here.
import { env, exports } from 'cloudflare:workers';
import { evictDurableObject, reset, runInDurableObject } from 'cloudflare:test';
import { Effect } from 'effect';
import { afterEach, describe, expect, it } from 'vitest';
import { backendClient, type BackendClient } from '../../src/backend/client';
import { backendOver } from '../../src/backend/http';
import { BackendFailed, NotAllowed, NotFound, Taken } from '../../src/backend/refusals';

const { CHOIR, FILES } = env;
const rpc = backendOver((request) => exports.default.fetch(request));
const choir = () => CHOIR.getByName('choir');

/** Each test has a choir of its own. */
afterEach(reset);

const run = Effect.runPromise;
const refusal = <A, E>(effect: Effect.Effect<A, E>) => run(Effect.flip(effect));

const signIn = async (email: string): Promise<BackendClient> => {
  const { token } = await run(
    backendClient(rpc, null).call('signIn', {
      googleId: email,
      email,
      emailVerified: true,
      name: null,
      avatarUrl: null,
    }),
  );
  return backendClient(rpc, token);
};

/** An Owner, from the OWNER_EMAILS setting in vitest.config.ts. */
const signInOwner = () => signIn('owner@example.test');

const body = (text: string) =>
  new ReadableStream<Uint8Array>({
    start: (controller) => {
      controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
const track = (piece: Awaited<ReturnType<typeof addPiece>>, size: number) => ({
  piece,
  voicePart: null,
  kind: null,
  label: 'Élan',
  durationSeconds: null,
  contentType: 'audio/mpeg',
  size,
});

const addPiece = (owner: BackendClient, title = 'Kyrie') =>
  run(owner.call('addPiece', { title, composer: 'Mozart', notes: '' }));

describe('the Durable Object', () => {
  it('sets itself up, with the owner emails from its settings', async () => {
    const owner = await signInOwner();

    expect((await run(owner.call('whoAmI')))?.permissions).toContain('manage-admins');
    expect((await run(owner.call('voiceParts'))).map(({ name }) => name)).toEqual([
      'Soprano',
      'Alto',
      'Tenor',
      'Bass',
    ]);
  });

  it('keeps what it holds when it is stopped and started again', async () => {
    const owner = await signInOwner();
    const id = await addPiece(owner);

    await evictDurableObject(choir());

    expect(await run(owner.call('piece', { id }))).toMatchObject({ title: 'Kyrie' });
  });

  it('sends refusals and dates across as what they were', async () => {
    const owner = await signInOwner();
    const pending = await signIn('pending@example.test');
    const piece = await addPiece(owner);
    const startsAt = new Date('2027-05-01T18:00:00Z');
    await run(
      owner.call('addPerformance', {
        name: 'Gala',
        startsAt,
        endsAt: new Date('2027-05-01T20:00:00Z'),
        venue: '',
        notes: '',
        isMajor: false,
        pieces: [piece],
      }),
    );

    expect((await run(owner.call('events')))[0]?.startsAt).toEqual(startsAt);
    const refused = await refusal(pending.call('repertoire'));
    expect(refused).toBeInstanceOf(NotAllowed);
    expect(refused).toMatchObject({ needs: 'read' });
    const again = owner.call('addPiece', { title: 'KYRIE', composer: 'mozart', notes: '' });
    expect(await refusal(again)).toBeInstanceOf(Taken);
  });

  it('undoes a whole call that is refused or fails part-way, and goes on working', async () => {
    const owner = await signInOwner();
    const piece = await addPiece(owner);
    const times = {
      startsAt: new Date('2027-05-01T18:00:00Z'),
      endsAt: new Date('2027-05-01T20:00:00Z'),
    };
    const add = (name: string, pieces: readonly (typeof piece)[]) =>
      owner.call('addPerformance', {
        name,
        ...times,
        venue: '',
        notes: '',
        isMajor: false,
        pieces,
      });
    const [empty, full] = [await run(add('Empty', [])), await run(add('Full', [piece]))];

    // Refused at the second Event, after the first has been written.
    const refused = owner.call('addPieceToEvents', { piece, events: [empty, full] });
    expect(await refusal(refused)).toBeInstanceOf(Taken);
    await runInDurableObject(choir(), (_, { storage }) => {
      storage.sql.exec(`create trigger broken before insert on event_pieces
        begin select raise(abort, 'broken'); end`);
    });
    expect(await refusal(add('Broken', [piece]))).toBeInstanceOf(BackendFailed);

    const stored = await run(owner.call('eventsWithPieces'));
    expect(stored.map(({ name, pieces }) => [name, pieces.length])).toEqual([
      ['Empty', 0],
      ['Full', 1],
    ]);
  });

  it('takes calls made at the same time one after another', async () => {
    const owner = await signInOwner();
    const titles = Array.from({ length: 20 }, (_, index) => `Piece ${index.toString()}`);

    await Promise.all(titles.map((title) => addPiece(owner, title)));
    const same = await Promise.all(
      titles.map(() =>
        run(Effect.result(owner.call('addPiece', { title: 'Same', composer: 'X', notes: '' }))),
      ),
    );

    expect(await run(owner.call('repertoire'))).toHaveLength(titles.length + 1);
    expect(same.filter(({ _tag }) => _tag === 'Success')).toHaveLength(1);
  });

  it('takes a list longer than the 100 values one of its queries may be given', async () => {
    const owner = await signInOwner();
    const pieces = await Promise.all(
      Array.from({ length: 120 }, (_, index) => addPiece(owner, `Piece ${index.toString()}`)),
    );
    const id = await run(
      owner.call('addPerformance', {
        name: 'Marathon',
        startsAt: new Date('2027-05-01T18:00:00Z'),
        endsAt: new Date('2027-05-02T18:00:00Z'),
        venue: '',
        notes: '',
        isMajor: false,
        pieces,
      }),
    );

    await run(owner.call('reorderEvent', { id, ordered: pieces.toReversed() }));

    const stored = await run(owner.call('event', { id }));
    expect(stored?.pieces.map((piece) => piece.id)).toEqual(pieces.toReversed());
  });
});

describe('the R2 bucket', () => {
  it('stores an upload, opens it whole or in part, and lets it go with its track', async () => {
    const owner = await signInOwner();
    const piece = await addPiece(owner);
    const id = await run(owner.upload('practice-track', track(piece, 10), body('0123456789')));
    const file = { kind: 'practice-track', piece, id } as const;

    const whole = await run(owner.openFile(file, null));
    expect(whole).toMatchObject({ size: 10, contentType: 'audio/mpeg', range: null });
    expect(await new Response(whole.body).text()).toBe('0123456789');
    const part = await run(owner.openFile(file, 'bytes=2-5'));
    expect(part.range).toEqual({ start: 2, end: 5 });
    expect(await new Response(part.body).text()).toBe('2345');
    const [stored] = (await FILES.list()).objects;
    expect((await FILES.head(stored?.key ?? ''))?.httpMetadata?.contentType).toBe('audio/mpeg');

    await run(owner.call('deletePiece', { id: piece }));
    expect((await FILES.list()).objects).toEqual([]);
    expect(await refusal(owner.openFile(file, null))).toBeInstanceOf(NotFound);
  });

  it.each([9, 11])('keeps nothing of 10 bytes announced as %i', async (size) => {
    const owner = await signInOwner();
    const piece = await addPiece(owner);

    const refused = await refusal(
      owner.upload('practice-track', track(piece, size), body('0123456789')),
    );

    expect(refused).toMatchObject({ _tag: 'Invalid', rule: 'incomplete' });
    expect((await FILES.list()).objects).toEqual([]);
  });
});
