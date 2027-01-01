import { describe, expect, it } from 'vitest';
import { suggestShortLabel } from './voice-parts';

describe('suggestShortLabel', () => {
  it('is the first letter, in capitals, plus any number', () => {
    expect(suggestShortLabel('Soprano')).toBe('S');
    expect(suggestShortLabel('Alto 1')).toBe('A1');
    expect(suggestShortLabel('Tenor 2')).toBe('T2');
    expect(suggestShortLabel('alto 2')).toBe('A2');
  });

  it('copes with extra spaces and a number written without one', () => {
    expect(suggestShortLabel('  Bass 2  ')).toBe('B2');
    expect(suggestShortLabel('Bass2')).toBe('B2');
  });

  it('takes the first letter of a compound name and ignores a number in the middle', () => {
    expect(suggestShortLabel('Mezzo-Soprano')).toBe('M');
    expect(suggestShortLabel('Tenor 1 Solo')).toBe('T');
  });

  it('keeps to three characters, the most a short label may have', () => {
    expect(suggestShortLabel('Soprano 12')).toBe('S12');
    expect(suggestShortLabel('Soprano 123')).toBe('S12');
  });

  it('is empty when the name has nothing to take a letter from', () => {
    expect(suggestShortLabel('   ')).toBe('');
    expect(suggestShortLabel('—')).toBe('');
  });
});
