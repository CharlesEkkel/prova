// Reads the notes out of a MIDI file, one list for each track that has any.

export type Note = { readonly start: number; readonly end: number; readonly pitch: number };
type Ticks = Note;

const textOf = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

/** Reads a MIDI file's bytes in order. */
const reader = (bytes: Uint8Array) => {
  let at = 0;
  const take = (count: number): Uint8Array => bytes.subarray(at, (at += count));
  const number = (count: number): number =>
    take(count).reduce((total, byte) => total * 256 + byte, 0);
  /** A number of up to four bytes, seven bits to each. */
  const length = (): number => {
    let total = 0;
    for (;;) {
      const byte = number(1);
      total = total * 128 + (byte & 127);
      if (byte < 128) return total;
    }
  };
  const peek = (): number => bytes[at] ?? 0;
  return { take, number, length, peek, isDone: () => at >= bytes.length };
};

type Tempo = { readonly at: number; readonly microsPerBeat: number };

const trackOf = (bytes: Uint8Array) => {
  const { take, number, length, peek, isDone } = reader(bytes);
  const notes: Ticks[] = [];
  const tempos: Tempo[] = [];
  const sounding = new Map<number, number>();
  let now = 0;
  let status = 0;
  while (!isDone()) {
    now += length();
    if (peek() >= 128) status = number(1);
    if (status === 0xff) {
      const kind = number(1);
      const body = take(length());
      if (kind === 0x51) {
        tempos.push({ at: now, microsPerBeat: body.reduce((sum, byte) => sum * 256 + byte, 0) });
      }
      continue;
    }
    if (status >= 0xf0) {
      take(length());
      continue;
    }
    const message = status >> 4;
    const pitch = number(1);
    const velocity = message === 0xc || message === 0xd ? 0 : number(1);
    if (message !== 0x8 && message !== 0x9) continue;
    const start = sounding.get(pitch);
    if (start !== undefined) {
      if (now > start) notes.push({ start, end: now, pitch });
      sounding.delete(pitch);
    }
    if (message === 0x9 && velocity > 0) sounding.set(pitch, now);
  }
  return { notes, tempos };
};

/** The notes of every track that has any, in seconds from the start. */
export const notesIn = (file: Uint8Array): readonly (readonly Note[])[] => {
  const { take, number } = reader(file);
  if (textOf(take(4)) !== 'MThd') throw new Error('this is not a MIDI file');
  number(4);
  number(2);
  const count = number(2);
  const ticksPerBeat = number(2);
  const tracks = Array.from({ length: count }, () => {
    take(4);
    return trackOf(take(number(4)));
  });
  const tempos = tracks.flatMap((track) => track.tempos).toSorted((a, b) => a.at - b.at);

  /** When a tick comes, going through every tempo before it. */
  const seconds = (tick: number): number => {
    let total = 0;
    let from = 0;
    let microsPerBeat = 500_000;
    for (const tempo of tempos.filter(({ at }) => at < tick)) {
      total += (tempo.at - from) * microsPerBeat;
      from = tempo.at;
      microsPerBeat = tempo.microsPerBeat;
    }
    return (total + (tick - from) * microsPerBeat) / ticksPerBeat / 1e6;
  };
  return tracks
    .filter(({ notes }) => notes.length > 0)
    .map(({ notes }) =>
      notes
        .map(({ start, end, pitch }) => ({ start: seconds(start), end: seconds(end), pitch }))
        .toSorted((a, b) => a.start - b.start || b.pitch - a.pitch),
    );
};

/**
 * One of the two voices written together on a staff. Where both start together it is the higher or
 * the lower note; where one holds while the other moves, the moving note is the other voice's; a note
 * on its own is sung by both.
 */
export const voiceOnStaff = (staff: readonly Note[], voice: 'upper' | 'lower'): readonly Note[] =>
  staff.filter((note) => {
    const others = staff.filter(
      (other) => other !== note && other.start <= note.start && other.end > note.start + 0.01,
    );
    return others.every(({ pitch }) =>
      voice === 'upper' ? note.pitch > pitch : note.pitch < pitch,
    );
  });
