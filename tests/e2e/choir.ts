// Arranging the choir for a browser test: real calls to the backend the app is using, mostly as the
// Owner. Google is never involved; the backend is told who signed in, as the app would tell it.
import { randomUUID } from 'node:crypto';
import { Effect } from 'effect';
import { backendClient, type BackendClient, type MethodOutput } from '../../src/backend/client';
import { backendOver } from '../../src/backend/http';
import type { Refusal } from '../../src/backend/refusals';
import type { Permission } from '../../src/lib/core/permissions';
import type { PieceId } from '../../src/lib/core/pieces';
import type { TrackKind } from '../../src/lib/core/practice-tracks';
import { silentMp3 } from '../audio-fixtures';
import { samplePdf } from '../pdf-fixtures';
import { backendOrigin, ownerEmail } from './origins';

const rpc = backendOver((request) => fetch(request), backendOrigin);

/** The value of a call that is expected to work. */
export const valueOf = <A>(effect: Effect.Effect<A, Refusal>): Promise<A> =>
  Effect.runPromise(effect);

export type TestSinger = BackendClient & {
  readonly id: string;
  readonly email: string;
  readonly token: string;
};

const signIn = async (email: string, name: string): Promise<TestSinger> => {
  const { token } = await valueOf(
    backendClient(rpc, null).call('signIn', {
      googleId: `google-${email}`,
      email,
      emailVerified: true,
      name,
      avatarUrl: 'https://example.test/avatar.png',
    }),
  );
  const client = backendClient(rpc, token);
  const me = await valueOf(client.call('whoAmI'));
  if (me === null) throw new Error('the test Singer has no session');
  return { ...client, id: me.id, email, token };
};

/** A brand-new person: no Voice Part chosen, no Roles. */
export const signInNewSinger = (name = 'Test Singer'): Promise<TestSinger> =>
  signIn(`singer-${randomUUID()}@example.test`, name);

const signedInOwner: { current: Promise<TestSinger> | null } = { current: null };
/** The choir's Owner, signed in once for each test process. */
export const owner = (): Promise<TestSinger> =>
  (signedInOwner.current ??= signIn(ownerEmail, 'Olive Owner'));

/** The Singers as an Admin sees them. */
export const listedSinger = async (
  id: string,
): Promise<MethodOutput<'singers'>[number] | undefined> =>
  (await valueOf((await owner()).call('singers'))).find((singer) => singer.id === id);

/** Gives a Singer one more Role. */
export const giveRole = async (singer: string, role: string): Promise<void> => {
  const held = (await listedSinger(singer))?.roles.map(({ id }) => id) ?? [];
  await valueOf((await owner()).call('setSingerRoles', { singer, roles: [...held, role] }));
};

export const createRole = async (
  name: string,
  permissions: readonly Permission[],
): Promise<string> => valueOf((await owner()).call('createRole', { name, permissions }));

/** Gives a Singer a new Role holding exactly these Permissions. */
export const grantRole = async (
  { id }: Pick<TestSinger, 'id'>,
  permissions: readonly Permission[],
): Promise<void> => giveRole(id, await createRole(`role-${randomUUID()}`, permissions));

export const makeAdmin = async ({ id }: Pick<TestSinger, 'id'>): Promise<void> => {
  const roles = await valueOf((await owner()).call('roles'));
  const admin = roles.find(({ isBuiltin, name }) => isBuiltin && name === 'Admin');
  if (admin === undefined) throw new Error('the Admin Role is not seeded');
  await giveRole(id, admin.id);
};

export const voicePartId = async (name: string): Promise<string> => {
  const found = (await valueOf((await owner()).call('voiceParts'))).find(
    (part) => part.name === name,
  );
  if (found === undefined) throw new Error(`there is no Voice Part called ${name}`);
  return found.id;
};

export const removeVoicePartsNamed = async (names: readonly string[]): Promise<void> => {
  const { call } = await owner();
  const parts = await valueOf(call('voiceParts'));
  for (const { id } of parts.filter(({ name }) => names.includes(name))) {
    await valueOf(call('removeVoicePart', { id }));
  }
};

/** Adds a Piece and answers with its id. */
export const addPiece = async (title: string, composer = 'Anon', notes = ''): Promise<PieceId> =>
  valueOf((await owner()).call('addPiece', { title, composer, notes }));

/** Deletes these Pieces with everything they hold, so the shared choir is left as it was found. */
export const removePiecesTitled = async (titles: readonly string[]): Promise<void> => {
  const { call } = await owner();
  const pieces = await valueOf(call('repertoire'));
  for (const { id } of pieces.filter(({ title }) => titles.includes(title))) {
    await valueOf(call('deletePiece', { id }));
  }
};

const fileOf = (bytes: Uint8Array<ArrayBuffer>) => ({
  size: bytes.byteLength,
  body: new Blob([bytes]).stream(),
});

type Track = {
  /** The name of a Voice Part; the Combined Track without one. */
  readonly part?: string;
  /** Part only, unless it says otherwise. */
  readonly kind?: TrackKind;
  readonly label?: string;
  readonly seconds?: number;
};

/** Uploads a silent Practice Track and answers with its id. */
export const addTrack = async (piece: PieceId, track: Track = {}): Promise<string> => {
  const seconds = track.seconds ?? 30;
  const { size, body } = fileOf(silentMp3(seconds));
  const about = {
    piece,
    voicePart: track.part === undefined ? null : await voicePartId(track.part),
    kind: track.part === undefined ? null : (track.kind ?? 'part-only'),
    label: track.label ?? '',
    durationSeconds: seconds,
    contentType: 'audio/mpeg',
    size,
  };
  return valueOf((await owner()).upload('practice-track', about, body));
};

type Score = { readonly label?: string; readonly pages?: number; readonly choir?: boolean };

/** Uploads a PDF as a Score and answers with its id. */
export const addScore = async (piece: PieceId, score: Score = {}): Promise<string> => {
  const { size, body } = fileOf(samplePdf(score.pages ?? 3));
  const about = {
    piece,
    label: score.label ?? 'Full score',
    makeChoirScore: score.choir ?? false,
    contentType: 'application/pdf',
    size,
  };
  return valueOf((await owner()).upload('score', about, body));
};

/** Adds a Performance holding these Pieces in this order, and answers with its id. */
export const addPerformance = async (
  name: string,
  pieces: readonly PieceId[] = [],
  startsAt = '2030-06-01T18:00:00Z',
  endsAt = '2030-06-01T20:00:00Z',
  venue = '',
  isMajor = false,
): Promise<string> =>
  valueOf(
    (await owner()).call('addPerformance', {
      name,
      startsAt: new Date(startsAt),
      endsAt: new Date(endsAt),
      venue,
      isMajor,
      pieces,
    }),
  );

export const removePerformancesNamed = async (names: readonly string[]): Promise<void> => {
  const { call } = await owner();
  const performances = await valueOf(call('performances'));
  for (const { id } of performances.filter(({ name }) => names.includes(name))) {
    await valueOf(call('deletePerformance', { id }));
  }
};
