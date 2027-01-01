import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { notesIn, voiceOnStaff, type Note } from './midi';
import { pieces } from './programme';

const note = (start: number, end: number, pitch: number): Note => ({ start, end, pitch });

describe('voiceOnStaff', () => {
  it('takes the higher or lower of two notes, and gives both voices a note on its own', () => {
    const staff = [note(0, 1, 72), note(0, 1, 67), note(1, 2, 69)];
    expect(voiceOnStaff(staff, 'upper').map(({ pitch }) => pitch)).toEqual([72, 69]);
    expect(voiceOnStaff(staff, 'lower').map(({ pitch }) => pitch)).toEqual([67, 69]);
  });

  it('gives a note that moves under or over a held one to the voice that moves', () => {
    const staff = [note(0, 2, 72), note(0, 1, 67), note(1, 2, 65)];
    expect(voiceOnStaff(staff, 'upper').map(({ pitch }) => pitch)).toEqual([72]);
    expect(voiceOnStaff(staff, 'lower').map(({ pitch }) => pitch)).toEqual([67, 65]);
  });
});

describe('the sample music', () => {
  it.each(pieces.filter(({ voices }) => voices.length > 0))(
    'gives every voice of $title one note at a time, for most of the Piece',
    ({ file, voices }) => {
      const staves = notesIn(readFileSync(`scripts/sample-choir/music/${file}.mid`));
      const end = Math.max(...staves.flat().map((each) => each.end));
      for (const voice of voices) {
        const staff = staves[voice.track] ?? [];
        const sung = 'line' in voice ? voiceOnStaff(staff, voice.line) : staff;
        const time = sung.reduce((total, each) => total + each.end - each.start, 0);
        expect(time / end).toBeGreaterThan(0.6);
        expect(time / end).toBeLessThan(1.1);
      }
    },
  );
});
