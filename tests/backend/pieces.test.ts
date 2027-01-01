// The Repertoire's Pieces, and what it refuses.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  composerMaxLength,
  notesMaxLength,
  pieceIdOf,
  titleMaxLength,
} from '../../src/lib/core/pieces';
import { newChoir, refusalOf, uploadScore, uploadTrack, valueOf, type Choir } from './support';

const gone = () => pieceIdOf(randomUUID()) ?? expect.fail('not a Piece id');

const add = ({ librarian }: Choir, title: string, composer = 'Anon', notes = '') =>
  librarian.call('addPiece', { title, composer, notes });

describe('reading the Repertoire', () => {
  it('lists every Piece A to Z, with what depends on it, and finds one by its id', async () => {
    const choir = await newChoir();
    const reader = await choir.singerHolding('read');
    const second = await choir.addPiece('Sanctus', 'Fauré');
    const first = await choir.addPiece('agnus dei', 'Barber');
    await valueOf(uploadTrack(choir.librarian, first));
    await valueOf(uploadTrack(choir.librarian, first));
    await valueOf(uploadScore(choir.librarian, first));
    await choir.addPerformance([first]);

    const entry = {
      id: first,
      title: 'agnus dei',
      composer: 'Barber',
      notes: '',
      practiceTracks: 2,
      scores: 1,
      performances: 1,
    };
    const listed = await valueOf(reader.call('repertoire'));
    expect(listed.map(({ id }) => id)).toEqual([first, second]);
    expect(listed[0]).toEqual(entry);
    expect(await valueOf(reader.call('piece', { id: first }))).toEqual(entry);
    expect(await valueOf(reader.call('piece', { id: gone() }))).toBeNull();
  });
});

describe('adding a Piece', () => {
  it('tidies its text and keeps the line breaks in the notes', async () => {
    const choir = await newChoir();

    const id = await valueOf(add(choir, ' Ave   Maria ', '  Franz   Biebl ', ' Softly.\n\nSlow. '));

    expect(await valueOf(choir.librarian.call('piece', { id }))).toMatchObject({
      title: 'Ave Maria',
      composer: 'Franz Biebl',
      notes: 'Softly.\n\nSlow.',
    });
  });

  it('takes text at its limits, and refuses text that is over or missing', async () => {
    const choir = await newChoir();
    const title = 'é'.repeat(titleMaxLength);
    const composer = 'é'.repeat(composerMaxLength);
    const notes = 'é'.repeat(notesMaxLength);

    expect(await refusalOf(add(choir, title, composer, notes))).toBeNull();
    for (const [t, c, n] of [
      [`${title}x`, 'Anon', ''],
      ['T', `${composer}x`, ''],
      ['T', 'Anon', `${notes}x`],
      ['   ', 'Anon', ''],
      ['T', '  ', ''],
    ] as const) {
      expect(await refusalOf(add(choir, t, c, n))).toBe('Invalid: text');
    }
  });
});

describe('a title and composer', () => {
  it('may not both repeat, ignoring case, accents’ case and extra spaces', async () => {
    const choir = await newChoir();
    await valueOf(add(choir, 'Requiem', 'Maurice DURUFLÉ'));

    expect(await refusalOf(add(choir, '  REQUIEM ', 'maurice   duruflé'))).toBe(
      'Taken: title-and-composer',
    );
    expect(await refusalOf(add(choir, 'Requiem', 'Gabriel Fauré'))).toBeNull();
  });

  it('may not repeat on edit either, but a Piece keeps its own', async () => {
    const choir = await newChoir();
    const first = await choir.addPiece('Sanctus', 'Fauré');
    const second = await choir.addPiece('Sanctus', 'Duruflé');
    const update = (id: typeof first, composer: string) =>
      choir.librarian.call('updatePiece', { id, title: 'SANCTUS', composer, notes: 'Slowly' });

    expect(await refusalOf(update(second, 'FAURÉ'))).toBe('Taken: title-and-composer');
    expect(await refusalOf(update(first, 'Fauré'))).toBeNull();
    expect(await valueOf(choir.librarian.call('piece', { id: first }))).toMatchObject({
      title: 'SANCTUS',
      notes: 'Slowly',
    });
  });
});

describe('a Piece that is gone', () => {
  it('can be neither edited nor deleted', async () => {
    const { librarian } = await newChoir();

    expect(
      await refusalOf(
        librarian.call('updatePiece', { id: gone(), title: 'T', composer: 'C', notes: '' }),
      ),
    ).toBe('NotFound: Piece');
    expect(await refusalOf(librarian.call('deletePiece', { id: gone() }))).toBe('NotFound: Piece');
  });
});

describe('deleting a Piece', () => {
  it('takes its tracks, Scores, their files and its places in Performances with it', async () => {
    const choir = await newChoir();
    const [leaving, staying] = [await choir.addPiece(), await choir.addPiece()];
    const performance = await choir.addPerformance([leaving, staying]);
    await valueOf(uploadTrack(choir.librarian, leaving));
    await valueOf(uploadScore(choir.librarian, leaving));
    await valueOf(uploadScore(choir.librarian, staying));
    expect(await choir.storedFiles()).toHaveLength(3);

    await valueOf(choir.librarian.call('deletePiece', { id: leaving }));

    expect(await valueOf(choir.librarian.call('piece', { id: leaving }))).toBeNull();
    expect(await valueOf(choir.librarian.call('practiceTracks', { piece: leaving }))).toEqual([]);
    const after = await valueOf(choir.librarian.call('performance', { id: performance }));
    expect(after?.pieces.map(({ id }) => id)).toEqual([staying]);
    const files = await choir.storedFiles();
    expect(files).toHaveLength(1);
    expect(files[0]?.startsWith(staying)).toBe(true);
  });
});
