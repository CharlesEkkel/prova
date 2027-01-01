// Events and their running orders, and what they refuse.
import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import { eventIdOf } from '../../src/lib/core/events';
import { pieceIdOf } from '../../src/lib/core/pieces';
import { newChoir, refusalOf, uploadTrack, valueOf, type Choir } from './support';

type EventId = Awaited<ReturnType<Choir['addEvent']>>;

const gone = () => eventIdOf(randomUUID()) ?? expect.fail('not an Event id');
const gonePiece = () => pieceIdOf(randomUUID()) ?? expect.fail('not a Piece id');

const details = {
  name: 'Spring concert',
  startsAt: new Date('2027-03-01T19:00:00Z'),
  endsAt: new Date('2027-03-01T21:00:00Z'),
  venue: 'St Mary’s',
  notes: 'Arrive by 18:00.\nConcert dress.',
};
const fresh = { ...details, isMajor: false, pieces: [] };

const runningOrder = async ({ librarian }: Choir, id: EventId) =>
  (await valueOf(librarian.call('event', { id })))?.pieces.map((piece) => piece.id);

const somePieces = async ({ addPiece }: Choir) =>
  [await addPiece(), await addPiece(), await addPiece()] as const;

describe('creating an Event', () => {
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

    const stored = await valueOf(choir.librarian.call('event', { id }));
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
    expect(await valueOf(choir.librarian.call('events'))).toEqual([]);
  });

  it('refuses a blank or long name, a long venue, and an end that is not after the start', async () => {
    const { librarian } = await newChoir();
    const add = (change: Partial<typeof fresh>) =>
      refusalOf(librarian.call('addPerformance', { ...fresh, ...change }));

    expect(await add({ name: '   ' })).toBe('Invalid: text');
    expect(await add({ name: 'x'.repeat(121) })).toBe('Invalid: text');
    expect(await add({ venue: 'x'.repeat(121) })).toBe('Invalid: text');
    expect(await add({ notes: 'x'.repeat(2001) })).toBe('Invalid: text');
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

describe('editing an Event', () => {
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

    expect(await refusalOf(editor.call('updateEvent', { id, ...change }))).toBeNull();
    // Its own name and start do not count as taken.
    const [venue, notes] = ['Cathedral', 'Now in the crypt.'];
    expect(await refusalOf(editor.call('updateEvent', { id, ...change, venue, notes }))).toBeNull();

    expect(await valueOf(choir.librarian.call('event', { id }))).toMatchObject({
      ...change,
      venue,
      notes,
      isMajor: true,
    });
  });

  it('follows the same rules as creating, and refuses one that is gone', async () => {
    const choir = await newChoir();
    await valueOf(choir.librarian.call('addPerformance', fresh));
    const id = await choir.addEvent();
    const edit = (change: object, target = id) =>
      refusalOf(choir.librarian.call('updateEvent', { id: target, ...details, ...change }));

    expect(await edit({})).toBe('Taken: name-and-start');
    expect(await edit({ name: ' ' })).toBe('Invalid: text');
    expect(await edit({ endsAt: details.startsAt })).toBe('Invalid: times');
    expect(await edit({}, gone())).toBe('NotFound: Event');
  });
});

describe('marking an Event major', () => {
  it('is off by default, needs update, and may be done to any number', async () => {
    const choir = await newChoir();
    const ids = [await choir.addEvent(), await choir.addEvent()] as const;
    const marked = async () =>
      (await valueOf(choir.librarian.call('events'))).map(({ isMajor }) => isMajor);
    const editor = await choir.singerHolding('update');

    expect(await marked()).toEqual([false, false]);
    for (const id of ids) await valueOf(editor.call('markEvent', { id, isMajor: true }));
    expect(await marked()).toEqual([true, true]);

    for (const permission of ['read', 'append', 'delete'] as const) {
      const other = await choir.singerHolding(permission);
      expect(await refusalOf(other.call('markEvent', { id: ids[0], isMajor: false }))).toMatch(
        /^NotAllowed/,
      );
    }
    expect(await marked()).toEqual([true, true]);

    for (const id of ids) await valueOf(editor.call('markEvent', { id, isMajor: false }));
    expect(await marked()).toEqual([false, false]);
  });

  it('refuses one that is gone', async () => {
    const { librarian } = await newChoir();

    expect(await refusalOf(librarian.call('markEvent', { id: gone(), isMajor: true }))).toBe(
      'NotFound: Event',
    );
  });
});

describe('a running order', () => {
  it('takes a Piece at the end of several Events at once', async () => {
    const choir = await newChoir();
    const [held, piece] = await somePieces(choir);
    const [one, two] = [await choir.addEvent([held]), await choir.addEvent()];

    await valueOf(choir.librarian.call('addPieceToEvents', { piece, events: [one, two] }));

    expect(await runningOrder(choir, one)).toEqual([held, piece]);
    expect(await runningOrder(choir, two)).toEqual([piece]);
    const entries = await valueOf(choir.librarian.call('eventEntries'));
    expect(
      entries.filter(({ pieceId }) => pieceId === piece).map(({ eventId }) => eventId),
    ).toEqual(expect.arrayContaining([one, two]));
  });

  it('takes a Piece in none of them when one has it already or is gone', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const [empty, already] = [await choir.addEvent(), await choir.addEvent([piece])];
    const add = (events: readonly EventId[], added = piece) =>
      refusalOf(choir.librarian.call('addPieceToEvents', { piece: added, events }));

    expect(await add([empty, already])).toBe('Taken: already-in');
    expect(await add([empty, empty])).toBe('Taken: already-in');
    expect(await add([empty, gone()])).toBe('NotFound: Event');
    expect(await add([empty], gonePiece())).toBe('NotFound: Piece');
    expect(await runningOrder(choir, empty)).toEqual([]);
  });

  it('loses a Piece from that Event only', async () => {
    const choir = await newChoir();
    const [first, second, third] = await somePieces(choir);
    const event = await choir.addEvent([first, second, third]);
    const other = await choir.addEvent([second]);
    const remove = () =>
      refusalOf(choir.librarian.call('removePieceFromEvent', { event, piece: second }));

    expect(await remove()).toBeNull();
    expect(await remove()).toBe('NotFound: Piece');
    expect(await runningOrder(choir, event)).toEqual([first, third]);
    expect(await runningOrder(choir, other)).toEqual([second]);

    // A Piece added after a gap still goes last.
    await valueOf(
      choir.librarian.call('addPieceToEvents', {
        piece: second,
        events: [event],
      }),
    );
    expect(await runningOrder(choir, event)).toEqual([first, third, second]);
  });

  it('is set whole, for that Event only, and a stale list is refused', async () => {
    const choir = await newChoir();
    const [first, second, third] = await somePieces(choir);
    const id = await choir.addEvent([first, second]);
    const other = await choir.addEvent([first, second]);
    const reorder = (ordered: readonly (typeof first)[], target = id) =>
      refusalOf(choir.librarian.call('reorderEvent', { id: target, ordered }));

    for (const stale of [[second], [second, first, third], [second, second], []]) {
      expect(await reorder(stale)).toBe('Invalid: stale-list');
    }
    expect(await reorder([], gone())).toBe('NotFound: Event');
    expect(await runningOrder(choir, id)).toEqual([first, second]);
    expect(await reorder([second, first])).toBeNull();
    expect(await runningOrder(choir, id)).toEqual([second, first]);
    expect(await runningOrder(choir, other)).toEqual([first, second]);
  });
});

describe('deleting an Event', () => {
  it('leaves its Pieces in the Repertoire', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const id = await choir.addEvent([piece]);
    const remove = () => refusalOf(choir.librarian.call('deleteEvent', { id }));

    expect(await remove()).toBeNull();
    expect(await remove()).toBe('NotFound: Event');
    expect(await valueOf(choir.librarian.call('event', { id }))).toBeNull();
    expect(await valueOf(choir.librarian.call('piece', { id: piece }))).toMatchObject({
      events: 0,
    });
  });
});

describe('reading Events', () => {
  it('gives each with its Pieces and their tracks, the first uploaded first', async () => {
    const choir = await newChoir();
    const reader = await choir.singerHolding('read');
    const piece = await choir.addPiece('Kyrie', 'Mozart');
    const alto = await choir.voicePartNamed('Alto');
    const combined = await valueOf(uploadTrack(choir.librarian, piece));
    const part = await valueOf(
      uploadTrack(choir.librarian, piece, { voicePart: alto, kind: 'part-only' }),
    );
    const [id, empty] = [await choir.addEvent([piece]), await choir.addEvent()];

    const all = await valueOf(reader.call('eventsWithPieces'));

    expect(all.find((event) => event.id === id)?.pieces).toEqual([
      {
        id: piece,
        title: 'Kyrie',
        composer: 'Mozart',
        note: '',
        tracks: [
          { id: combined, source: { type: 'combined' } },
          { id: part, source: { type: 'part', voicePartId: alto, kind: 'part-only' } },
        ],
      },
    ]);
    expect(all.find((event) => event.id === empty)?.pieces).toEqual([]);
    expect(await valueOf(reader.call('event', { id: gone() }))).toBeNull();
    const [listed] = await valueOf(reader.call('events'));
    expect(Object.keys(listed ?? {}).toSorted()).toEqual([
      'endsAt',
      'id',
      'isMajor',
      'kind',
      'name',
      'startsAt',
      'venue',
    ]);
  });
});

describe('the database', () => {
  it('itself refuses an end before the start and a major Rehearsal, whoever writes to it', async () => {
    const { sql } = await newChoir();
    const add = (endsAt: number, isMajor: number, kind: string) =>
      sql`insert into events values ('p', 'N', 'n', 2, ${endsAt}, '', ${isMajor}, 0, ${kind}, '')`;

    await expect(add(1, 0, 'performance')).rejects.toThrow();
    await expect(add(3, 1, 'rehearsal')).rejects.toThrow();
    await expect(add(3, 0, 'party')).rejects.toThrow();
    await expect(add(3, 1, 'performance')).resolves.toEqual([]);
  });

  it('itself refuses a note on a Performance’s Piece, and a change of kind', async () => {
    const choir = await newChoir();
    const piece = await choir.addPiece();
    const performance = await choir.addEvent([piece]);
    const empty = await choir.addEvent();

    await expect(choir.sql`update event_pieces set note = 'Louder'`).rejects.toThrow();
    await expect(
      choir.sql`insert into event_pieces values (${empty}, ${piece}, 1, 'Louder')`,
    ).rejects.toThrow();
    await expect(
      choir.sql`update events set kind = 'rehearsal' where id = ${performance}`,
    ).rejects.toThrow();
  });
});

const practice = {
  ...details,
  name: 'Rehearsal',
  pieces: [],
  repeatUntil: null,
};

describe('Rehearsals', () => {
  it('keep their Pieces in order, each with its one-line note', async () => {
    const choir = await newChoir();
    const adder = await choir.singerHolding('append');
    const [first, second] = await somePieces(choir);

    const id = await valueOf(
      adder.call('addRehearsals', {
        ...practice,
        pieces: [
          { id: second, note: '  From\n memory ' },
          { id: first, note: '' },
        ],
      }),
    );

    const stored = await valueOf(choir.librarian.call('event', { id }));
    expect(stored).toMatchObject({
      id,
      kind: 'rehearsal',
      name: 'Rehearsal',
      notes: details.notes,
      isMajor: false,
    });
    expect(stored?.pieces.map((piece) => [piece.id, piece.note])).toEqual([
      [second, 'From memory'],
      [first, ''],
    ]);
  });

  it('have notes changed with `update`, kept when the Pieces are reordered', async () => {
    const choir = await newChoir();
    const editor = await choir.singerHolding('update');
    const [first, second, third] = await somePieces(choir);
    const pieces = [first, second].map((id) => ({ id, note: 'Old' }));
    const event = await valueOf(choir.librarian.call('addRehearsals', { ...practice, pieces }));
    const note = (piece: typeof first, text: string, by = editor) =>
      refusalOf(by.call('noteRehearsalPiece', { event, piece, note: text }));

    expect(await note(first, 'x'.repeat(200))).toBeNull();
    expect(await note(first, 'New')).toBeNull();
    expect(await note(first, 'x'.repeat(201))).toBe('Invalid: note');
    expect(await note(third, 'Not in it')).toBe('NotFound: Piece');
    const adder = await choir.singerHolding('append');
    expect(await note(first, 'No', adder)).toBe('NotAllowed: update');
    await valueOf(editor.call('reorderEvent', { id: event, ordered: [second, first] }));

    const stored = await valueOf(choir.librarian.call('event', { id: event }));
    expect(stored?.pieces.map((piece) => [piece.id, piece.note])).toEqual([
      [second, 'Old'],
      [first, 'New'],
    ]);
  });

  it('are never major, and a Performance never has notes', async () => {
    const choir = await newChoir();
    const { librarian } = choir;
    const piece = await choir.addPiece();
    const performance = await choir.addEvent([piece]);
    const rehearsal = await valueOf(librarian.call('addRehearsals', practice));

    expect(await refusalOf(librarian.call('markEvent', { id: rehearsal, isMajor: true }))).toBe(
      'Invalid: not-a-performance',
    );
    expect(
      await refusalOf(
        librarian.call('noteRehearsalPiece', { event: performance, piece, note: 'Louder' }),
      ),
    ).toBe('Invalid: note');
  });

  it('repeat weekly at the same clock time, each on its own afterwards', async () => {
    const choir = await newChoir();
    const { librarian } = choir;
    await valueOf(
      (await choir.owner()).call('setChoirTimeZone', { choirTimeZone: 'Europe/London' }),
    );
    const piece = await choir.addPiece();
    const first = await valueOf(
      librarian.call('addRehearsals', {
        ...practice,
        startsAt: new Date('2027-03-23T19:00:00Z'),
        endsAt: new Date('2027-03-23T21:00:00Z'),
        pieces: [{ id: piece, note: 'Slowly' }],
        repeatUntil: '2027-04-06',
      }),
    );
    await valueOf(
      librarian.call('noteRehearsalPiece', { event: first, piece, note: 'Up to speed' }),
    );

    const all = (await valueOf(librarian.call('eventsWithPieces'))).toSorted(
      (a, b) => a.startsAt.getTime() - b.startsAt.getTime(),
    );
    expect(
      all.map(({ startsAt, pieces }) => [startsAt.toISOString(), pieces.map(({ note }) => note)]),
    ).toEqual([
      ['2027-03-23T19:00:00.000Z', ['Up to speed']],
      ['2027-03-30T18:00:00.000Z', ['Slowly']],
      ['2027-04-06T18:00:00.000Z', ['Slowly']],
    ]);
  });

  it('are all refused when one clashes, which the refusal names, or when they are too many', async () => {
    const { librarian } = await newChoir();
    const week = (startsAt: string, endsAt: string, repeatUntil: string | null) =>
      librarian.call('addRehearsals', {
        ...practice,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        repeatUntil,
      });
    await valueOf(week('2027-03-15T19:00:00Z', '2027-03-15T20:00:00Z', null));

    const clash = await Effect.runPromise(
      Effect.flip(week('2027-03-01T19:00:00Z', '2027-03-01T21:00:00Z', '2027-03-29')),
    );
    expect(clash).toMatchObject({ _tag: 'Taken', by: 'name-and-start', on: 'Mon 15 Mar 2027' });
    expect(
      await refusalOf(week('2027-03-01T19:00:00Z', '2027-03-01T21:00:00Z', '2028-06-01')),
    ).toBe('Invalid: repeat');
    expect(await valueOf(librarian.call('events'))).toHaveLength(1);
  });
});
