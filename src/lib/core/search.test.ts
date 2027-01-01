import { describe, expect, it } from 'vitest';
import { matchingPerformances, matchingPieces } from './search';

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

describe('matchingPerformances', () => {
  it('finds Performances by name or venue, keeping their order', () => {
    const carols = { name: 'Carols by Candlelight', venue: 'Town Hall' };
    const spring = { name: 'Spring Concert', venue: '' };
    const gala = { name: 'Gala', venue: 'City Hall' };

    expect(matchingPerformances([carols, spring, gala], 'hall')).toEqual([carols, gala]);
    expect(matchingPerformances([carols, spring, gala], 'spring')).toEqual([spring]);
  });
});
