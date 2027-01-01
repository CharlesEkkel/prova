// Puts the sample choir in the backend at `origin`, through the same calls the app makes. Safe to
// repeat: it adds what is missing and leaves everything else as it is.
import { readFile } from 'node:fs/promises';
import { Effect } from 'effect';
import { backendClient } from '../../src/backend/client';
import { backendOver } from '../../src/backend/http';
import type { Refusal } from '../../src/backend/refusals';
import { choirTimeZoneOf, defaultChoirTimeZone } from '../../src/lib/core/choir-time';
import { eventTimesOf } from '../../src/lib/core/events';
import type { PieceId } from '../../src/lib/core/pieces';
import { mix, mp3Of, secondsOf, sing } from './audio';
import { notesIn, voiceOnStaff } from './midi';
import {
  performances,
  pieces,
  rehearsals,
  type SamplePerformance,
  type SamplePiece,
  type SampleRehearsal,
} from './programme';

const valueOf = <A>(effect: Effect.Effect<A, Refusal>): Promise<A> => Effect.runPromise(effect);

const readMusic = async (name: string): Promise<Uint8Array<ArrayBuffer>> =>
  new Uint8Array(await readFile(`scripts/sample-choir/music/${name}`));

const signIn = async (origin: string, email: string) => {
  const rpc = backendOver((request) => fetch(request), origin);
  const { token } = await valueOf(
    backendClient(rpc, null).call('signIn', {
      googleId: `dev:${email}`,
      email,
      emailVerified: true,
      name: 'Libby Librarian',
      avatarUrl: null,
    }),
  );
  return backendClient(rpc, token);
};
type Librarian = Awaited<ReturnType<typeof signIn>>;

type Recording = {
  readonly part: string | null;
  readonly kind: 'part-only' | 'part-predominant' | null;
  readonly label: string;
  /** How loud each voice is, in the order of the Piece's voices. */
  readonly levels: readonly number[];
};

/** The recordings a Piece should have: everyone together, then each part by itself or over the rest. */
const recordingsOf = (piece: SamplePiece): readonly Recording[] => [
  ...(piece.hasCombinedTrack
    ? [{ part: null, kind: null, label: '', levels: piece.voices.map(() => 1) }]
    : []),
  ...piece.tracks.flatMap(({ parts, kind }) =>
    piece.voices
      .filter(({ part }) => parts.includes(part))
      .map((voice) => ({
        part: voice.part,
        kind,
        label: voice.label ?? '',
        levels: piece.voices.map((other) => {
          if (other === voice) return 1;
          return kind === 'part-only' ? 0 : 0.25;
        }),
      })),
  ),
];

const addTracks = async ({ call, upload }: Librarian, id: PieceId, piece: SamplePiece) => {
  const parts = await valueOf(call('voiceParts'));
  const existing = await valueOf(call('practiceTracks', { piece: id }));
  const wanted = recordingsOf(piece).flatMap((recording) => {
    const voicePart = parts.find(({ name }) => name === recording.part)?.id ?? null;
    // The choir may have renamed or removed a Voice Part.
    if (voicePart === null && recording.part !== null) return [];
    const isThere = existing.some(
      ({ source, label }) =>
        label === recording.label &&
        (source.type === 'combined'
          ? voicePart === null
          : source.voicePartId === voicePart && source.kind === recording.kind),
    );
    return isThere ? [] : [{ ...recording, voicePart }];
  });
  if (wanted.length === 0) return 0;

  const staves = notesIn(await readMusic(`${piece.file}.mid`));
  const voices = piece.voices.map(({ track, line }) => {
    const staff = staves[track] ?? [];
    return line === undefined ? staff : voiceOnStaff(staff, line);
  });
  const seconds = secondsOf(voices);
  const sung = voices.map((notes) => sing(notes, seconds));
  for (const { voicePart, kind, label, levels } of wanted) {
    const audio = await mp3Of(
      mix(sung.map((samples, index) => ({ samples, level: levels[index] ?? 0 }))),
    );
    const track = {
      piece: id,
      voicePart,
      kind,
      label,
      durationSeconds: Math.round(seconds),
      contentType: 'audio/mpeg',
      size: audio.byteLength,
    };
    await valueOf(upload('practice-track', track, new Blob([audio]).stream()));
  }
  return wanted.length;
};

const addScore = async ({ call, upload }: Librarian, id: PieceId, piece: SamplePiece) => {
  if ((await valueOf(call('scores', { piece: id }))).length > 0) return 0;
  const pdf = await readMusic(`${piece.file}.pdf`);
  const score = {
    piece: id,
    label: 'Full score',
    makeChoirScore: true,
    contentType: 'application/pdf',
    size: pdf.byteLength,
  };
  await valueOf(upload('score', score, new Blob([pdf]).stream()));
  return 1;
};

const addPieces = async (librarian: Librarian): Promise<ReadonlyMap<string, PieceId>> => {
  const { call } = librarian;
  const ids = new Map<string, PieceId>();
  for (const piece of pieces) {
    const { title, composer, notes } = piece;
    const known = (await valueOf(call('repertoire'))).find(
      (other) => other.title === title && other.composer === composer,
    );
    const id = known?.id ?? (await valueOf(call('addPiece', { title, composer, notes })));
    ids.set(title, id);
    const scores = await addScore(librarian, id, piece);
    const tracks = await addTracks(librarian, id, piece);
    console.log(
      `  ${title}: ${tracks.toString()} Practice Tracks and ${scores.toString()} Scores added`,
    );
  }
  return ids;
};

/** The date this many days from now, as YYYY-MM-DD. */
const dateIn = (days: number): string =>
  new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

const addEvents = async ({ call }: Librarian, ids: ReadonlyMap<string, PieceId>) => {
  const { choirTimeZone } = await valueOf(call('siteSettings'));
  const zone = choirTimeZoneOf(choirTimeZone) ?? defaultChoirTimeZone;
  const existing = await valueOf(call('events'));
  const isThere = ({ name }: { readonly name: string }) =>
    existing.some((event) => event.name === name);
  const timesOf = ({ name, inDays, from, to }: SamplePerformance | SampleRehearsal) => {
    const date = dateIn(inDays);
    const times = eventTimesOf(`${date}T${from}`, `${date}T${to}`, zone);
    if (times === null) throw new Error(`${name} has no valid times`);
    return times;
  };

  for (const event of performances.filter((one) => !isThere(one))) {
    const { name, venue, notes, isMajor, inDays } = event;
    const chosen = event.pieces.flatMap((title) => ids.get(title) ?? []);
    await valueOf(
      call('addPerformance', { name, venue, notes, isMajor, ...timesOf(event), pieces: chosen }),
    );
    console.log(`  ${name}, on ${dateIn(inDays)}`);
  }
  for (const event of rehearsals.filter((one) => !isThere(one))) {
    const { name, venue, notes, weeks, inDays } = event;
    const chosen = event.pieces.flatMap(({ title, note }) => {
      const id = ids.get(title);
      return id === undefined ? [] : [{ id, note }];
    });
    const repeatUntil = dateIn(inDays + (weeks - 1) * 7);
    await valueOf(
      call('addRehearsals', { name, venue, notes, ...timesOf(event), pieces: chosen, repeatUntil }),
    );
    console.log(
      `  ${name}, on ${dateIn(inDays)}${weeks > 1 ? ` and weekly to ${repeatUntil}` : ''}`,
    );
  }
};

export const fillChoir = async (origin: string, librarianEmail: string): Promise<void> => {
  const librarian = await signIn(origin, librarianEmail);
  const me = await valueOf(librarian.call('whoAmI'));
  if (me?.permissions.includes('append') !== true) {
    throw new Error('the local choir does not know its librarian yet: start `pnpm dev` again');
  }
  console.log('Pieces');
  const ids = await addPieces(librarian);
  console.log('Events');
  await addEvents(librarian, ids);
};
