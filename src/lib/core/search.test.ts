import { describe, expect, it } from 'vitest';
import { find, matchingPieces } from './search';

const ave = { title: 'Ave verum corpus', composer: 'Mozart' };
const gloria = { title: 'Gloria', composer: 'Vivaldi' };
const rose = { title: 'Es ist ein Ros’ entsprungen', composer: 'Praetorius' };
const noel = { title: 'Noël nouvelet', composer: 'Dvořák' };
const pieces = [ave, gloria, rose, noel];

describe('matchingPieces', () => {
  it('finds Pieces by title or composer, ignoring case and outer spaces, and all without a search', () => {
    expect(matchingPieces(pieces, '  mozart ')).toEqual([ave]);
    expect(matchingPieces(pieces, 'GLO')).toEqual([gloria]);
    expect(matchingPieces(pieces, '')).toEqual(pieces);
    expect(matchingPieces(pieces, '   ')).toEqual(pieces);
  });

  it('needs every word, in any order and from either', () => {
    expect(matchingPieces(pieces, 'mozart ave')).toEqual([ave]);
    expect(matchingPieces(pieces, 'mozart gloria')).toEqual([]);
  });

  it('finds accents and apostrophes typed plainly, and the other way round', () => {
    expect(matchingPieces(pieces, 'noel dvorak')).toEqual([noel]);
    expect(matchingPieces(pieces, "ros' ent")).toEqual([rose]);
    expect(matchingPieces(pieces, 'glória')).toEqual([gloria]);
  });
});

describe('a misspelled search', () => {
  const carol = { title: 'Carol', composer: 'Beethoven' };
  const all = [...pieces, carol];

  it.each([
    ['a letter missing', 'bethoven', carol],
    ['a letter added', 'mozzart', ave],
    ['a wrong letter', 'pretorios', rose],
    ['neighbours swapped', 'vivladi', gloria],
    ['a word half typed', 'vivlad', gloria],
    ['another word spelled right', 'ave mozrt', ave],
  ])('finds what was meant: %s', (_, search, meant) => {
    expect(matchingPieces(all, search)).toEqual([meant]);
  });

  it('finds nothing when it is too far off, or too short to tell', () => {
    expect(matchingPieces(all, 'mahler')).toEqual([]);
    expect(matchingPieces(all, 'avx')).toEqual([]);
    expect(matchingPieces(all, 'mozrt gloria')).toEqual([]);
  });
});

describe('find', () => {
  const carols = { name: 'Carols by Candlelight', venue: 'Town Hall' };
  const spring = { name: 'Spring Concert', venue: '' };
  const gala = { name: 'Gala', venue: 'City Hall' };
  const performances = [carols, spring, gala];
  const string = { title: 'String of Pearls', composer: 'Anon' };

  it('finds Performances by name or venue, keeping their order', () => {
    expect(find({ performances, pieces }, 'hall')).toEqual({
      performances: [carols, gala],
      pieces: [],
      nearly: false,
    });
  });

  it('leaves near misses out while anything of either kind matches as typed', () => {
    const among = { performances, pieces: [string] };

    expect(find(among, 'spring')).toEqual({ performances: [spring], pieces: [], nearly: false });
    expect(find(among, 'sprinf')).toEqual({ performances: [spring], pieces: [], nearly: true });
    expect(find(among, 'candelight')).toMatchObject({ performances: [carols], nearly: true });
  });
});
