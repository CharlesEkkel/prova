// Performances and their running orders, and what they refuse.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { performanceIdOf } from '../../src/lib/core/performances';
import { pieceIdOf } from '../../src/lib/core/pieces';
import { newChoir, refusalOf, uploadTrack, valueOf, type Choir } from './support';

type PerformanceId = Awaited<ReturnType<Choir['addPerformance']>>;

const gone = () => performanceIdOf(randomUUID()) ?? expect.fail('not a Performance id');
const gonePiece = () => pieceIdOf(randomUUID()) ?? expect.fail('not a Piece id');

const details = {
  name: 'Spring concert',
  startsAt: new Date('2027-03-01T19:00:00Z'),
  endsAt: new Date('2027-03-01T21:00:00Z'),
  venue: 'St Mary’s',
};
const fresh = { ...details, isMajor: false, pieces: [] };

const runningOrder = async ({ librarian }: Choir, id: PerformanceId) =>
  (await valueOf(librarian.call('performance', { id })))?.pieces.map((piece) => piece.id);

const somePieces = async ({ addPiece }: Choir) =>
  [await addPiece(), await addPiece(), await addPiece()] as const;

describe('creating a Performance', () => {
  it('keeps its details and its first Pieces, in the order given', async () => {
    const choir = await newChoir();
    const adder = await choir.singerHolding('append');
    const [first, second, third] = await somePieces(choir);

    const id = await valueOf(
      adder.call('addPerformance', {
        ...details,
        name: '  Spring   concert ',
        isMajor: true,
        pieces: [second, third, first],
      }),
    );

    const stored = await valueOf(choir.librarian.call('performance', { id }));
    expect(stored).toMatchObject({ id, ...details, isMajor: true });
    expect(stored?.pieces.map((piece) => piece.id)).toEqual([second, third, first]);
  });

  it('refuses a Piece twice or a Piece that is gone, and creates nothing', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const add = (pieces: readonly (typeof piece)[]) =>
      refusalOf(choir.librarian.call('addPerformance', { ...fresh, pieces }));

    expect(await add([piece, piece])).toBe('Taken: already-in');
    expect(await add([piece, gonePiece()])).toBe('NotFound: Piece');
    expect(await valueOf(choir.librarian.call('performances'))).toEqual([]);
  });

  it('refuses a blank or long name, a long venue, and an end that is not after the start', async () => {
    const { librarian } = await newChoir();
    const add = (change: Partial<typeof fresh>) =>
      refusalOf(librarian.call('addPerformance', { ...fresh, ...change }));

    expect(await add({ name: '   ' })).toBe('Invalid: text');
    expect(await add({ name: 'x'.repeat(121) })).toBe('Invalid: text');
    expect(await add({ venue: 'x'.repeat(121) })).toBe('Invalid: text');
    expect(await add({ endsAt: details.startsAt })).toBe('Invalid: times');
    expect(await add({ endsAt: new Date('2027-03-01T18:00:00Z') })).toBe('Invalid: times');
    expect(await add({ endsAt: new Date('nonsense') })).toBe('Invalid: input');
    expect(await add({ name: 'x'.repeat(120), venue: 'x'.repeat(120) })).toBeNull();
  });

  it('refuses a name and start that both repeat, but not the name alone', async () => {
    const { librarian } = await newChoir();
    const add = (change: Partial<typeof fresh>) =>
      refusalOf(librarian.call('addPerformance', { ...fresh, ...change }));

    expect(await add({})).toBeNull();
    expect(await add({ name: '  SPRING   concert ' })).toBe('Taken: name-and-start');
    expect(await add({ startsAt: new Date('2027-03-01T18:00:00Z') })).toBeNull();
  });
});

describe('editing a Performance', () => {
  it('changes its details, past or upcoming, and not whether it is major', async () => {
    const choir = await newChoir();
    const editor = await choir.singerHolding('update');
    const id = await valueOf(
      choir.librarian.call('addPerformance', { ...fresh, name: 'Old', isMajor: true }),
    );
    const change = {
      ...details,
      startsAt: new Date('2020-05-01T18:00:00Z'),
      endsAt: new Date('2020-05-01T20:00:00Z'),
    };

    expect(await refusalOf(editor.call('updatePerformance', { id, ...change }))).toBeNull();
    // Its own name and start do not count as taken.
    const venue = 'Cathedral';
    expect(await refusalOf(editor.call('updatePerformance', { id, ...change, venue }))).toBeNull();

    expect(await valueOf(choir.librarian.call('performance', { id }))).toMatchObject({
      ...change,
      venue,
      isMajor: true,
    });
  });

  it('follows the same rules as creating, and refuses one that is gone', async () => {
    const choir = await newChoir();
    await valueOf(choir.librarian.call('addPerformance', fresh));
    const id = await choir.addPerformance();
    const edit = (change: object, target = id) =>
      refusalOf(choir.librarian.call('updatePerformance', { id: target, ...details, ...change }));

    expect(await edit({})).toBe('Taken: name-and-start');
    expect(await edit({ name: ' ' })).toBe('Invalid: text');
    expect(await edit({ endsAt: details.startsAt })).toBe('Invalid: times');
    expect(await edit({}, gone())).toBe('NotFound: Performance');
  });
});

describe('marking a Performance major', () => {
  it('is off by default, needs update, and may be done to any number', async () => {
    const choir = await newChoir();
    const ids = [await choir.addPerformance(), await choir.addPerformance()] as const;
    const marked = async () =>
      (await valueOf(choir.librarian.call('performances'))).map(({ isMajor }) => isMajor);
    const editor = await choir.singerHolding('update');

    expect(await marked()).toEqual([false, false]);
    for (const id of ids) await valueOf(editor.call('markPerformance', { id, isMajor: true }));
    expect(await marked()).toEqual([true, true]);

    for (const permission of ['read', 'append', 'delete'] as const) {
      const other = await choir.singerHolding(permission);
      expect(
        await refusalOf(other.call('markPerformance', { id: ids[0], isMajor: false })),
      ).toMatch(/^NotAllowed/);
    }
    expect(await marked()).toEqual([true, true]);

    for (const id of ids) await valueOf(editor.call('markPerformance', { id, isMajor: false }));
    expect(await marked()).toEqual([false, false]);
  });

  it('refuses one that is gone', async () => {
    const { librarian } = await newChoir();

    expect(await refusalOf(librarian.call('markPerformance', { id: gone(), isMajor: true }))).toBe(
      'NotFound: Performance',
    );
  });
});

describe('a running order', () => {
  it('takes a Piece at the end of several Performances at once', async () => {
    const choir = await newChoir();
    const [held, piece] = await somePieces(choir);
    const [one, two] = [await choir.addPerformance([held]), await choir.addPerformance()];

    await valueOf(
      choir.librarian.call('addPieceToPerformances', { piece, performances: [one, two] }),
    );

    expect(await runningOrder(choir, one)).toEqual([held, piece]);
    expect(await runningOrder(choir, two)).toEqual([piece]);
    const entries = await valueOf(choir.librarian.call('performanceEntries'));
    expect(
      entries.filter(({ pieceId }) => pieceId === piece).map(({ performanceId }) => performanceId),
    ).toEqual(expect.arrayContaining([one, two]));
  });

  it('takes a Piece in none of them when one has it already or is gone', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const [empty, already] = [await choir.addPerformance(), await choir.addPerformance([piece])];
    const add = (performances: readonly PerformanceId[], added = piece) =>
      refusalOf(choir.librarian.call('addPieceToPerformances', { piece: added, performances }));

    expect(await add([empty, already])).toBe('Taken: already-in');
    expect(await add([empty, empty])).toBe('Taken: already-in');
    expect(await add([empty, gone()])).toBe('NotFound: Performance');
    expect(await add([empty], gonePiece())).toBe('NotFound: Piece');
    expect(await runningOrder(choir, empty)).toEqual([]);
  });

  it('loses a Piece from that Performance only', async () => {
    const choir = await newChoir();
    const [first, second, third] = await somePieces(choir);
    const performance = await choir.addPerformance([first, second, third]);
    const other = await choir.addPerformance([second]);
    const remove = () =>
      refusalOf(choir.librarian.call('removePieceFromPerformance', { performance, piece: second }));

    expect(await remove()).toBeNull();
    expect(await remove()).toBe('NotFound: Piece');
    expect(await runningOrder(choir, performance)).toEqual([first, third]);
    expect(await runningOrder(choir, other)).toEqual([second]);

    // A Piece added after a gap still goes last.
    await valueOf(
      choir.librarian.call('addPieceToPerformances', {
        piece: second,
        performances: [performance],
      }),
    );
    expect(await runningOrder(choir, performance)).toEqual([first, third, second]);
  });

  it('is set whole, for that Performance only, and a stale list is refused', async () => {
    const choir = await newChoir();
    const [first, second, third] = await somePieces(choir);
    const id = await choir.addPerformance([first, second]);
    const other = await choir.addPerformance([first, second]);
    const reorder = (ordered: readonly (typeof first)[], target = id) =>
      refusalOf(choir.librarian.call('reorderPerformance', { id: target, ordered }));

    for (const stale of [[second], [second, first, third], [second, second], []]) {
      expect(await reorder(stale)).toBe('Invalid: stale-list');
    }
    expect(await reorder([], gone())).toBe('NotFound: Performance');
    expect(await runningOrder(choir, id)).toEqual([first, second]);
    expect(await reorder([second, first])).toBeNull();
    expect(await runningOrder(choir, id)).toEqual([second, first]);
    expect(await runningOrder(choir, other)).toEqual([first, second]);
  });
});

describe('deleting a Performance', () => {
  it('leaves its Pieces in the Repertoire', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = await choir.addPerformance([piece]);
    const remove = () => refusalOf(choir.librarian.call('deletePerformance', { id }));

    expect(await remove()).toBeNull();
    expect(await remove()).toBe('NotFound: Performance');
    expect(await valueOf(choir.librarian.call('performance', { id }))).toBeNull();
    expect(await valueOf(choir.librarian.call('piece', { id: piece }))).toMatchObject({
      performances: 0,
    });
  });
});

describe('reading Performances', () => {
  it('gives each with its Pieces and their tracks, the first uploaded first', async () => {
    const choir = await newChoir();
    const reader = await choir.singerHolding('read');
    const piece = await choir.addPiece('Kyrie', 'Mozart');
    const alto = await choir.voicePartNamed('Alto');
    const combined = await valueOf(uploadTrack(choir.librarian, piece));
    const part = await valueOf(
      uploadTrack(choir.librarian, piece, { voicePart: alto, kind: 'part-only' }),
    );
    const [id, empty] = [await choir.addPerformance([piece]), await choir.addPerformance()];

    const all = await valueOf(reader.call('performancesWithPieces'));

    expect(all.find((performance) => performance.id === id)?.pieces).toEqual([
      {
        id: piece,
        title: 'Kyrie',
        composer: 'Mozart',
        tracks: [
          { id: combined, source: { type: 'combined' } },
          { id: part, source: { type: 'part', voicePartId: alto, kind: 'part-only' } },
        ],
      },
    ]);
    expect(all.find((performance) => performance.id === empty)?.pieces).toEqual([]);
    expect(await valueOf(reader.call('performance', { id: gone() }))).toBeNull();
    const [listed] = await valueOf(reader.call('performances'));
    expect(Object.keys(listed ?? {}).toSorted()).toEqual([
      'endsAt',
      'id',
      'isMajor',
      'name',
      'startsAt',
      'venue',
    ]);
  });
});

describe('the database', () => {
  it('itself refuses an end before the start, whoever writes to it', async () => {
    const choir = await newChoir();

    await expect(
      choir.sql`insert into performances values ('p', 'N', 'n', 2, 1, '', 0, 0)`,
    ).rejects.toThrow();
  });
});
