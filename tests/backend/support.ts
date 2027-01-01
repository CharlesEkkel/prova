// Backend test support: a whole choir of its own for each test, with its database in memory and its
// files in a temporary folder. Singers sign in through the backend as Google would leave them.
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { Effect, ManagedRuntime, Result } from 'effect';
import { SqlClient } from 'effect/sql';
import { onTestFinished } from 'vitest';
import { call, openFile, upload } from '../../src/backend/backend';
import { backendClient, type BackendClient } from '../../src/backend/client';
import { backendOver, serveBackend } from '../../src/backend/http';
import { nodeBackend, type NodeBackendOptions } from '../../src/backend/hosts/node';
import type { Refusal } from '../../src/backend/refusals';
import type { Permission } from '../../src/lib/core/permissions';
import { silentMp3 } from '../audio-fixtures';
import { samplePdf } from '../pdf-fixtures';

/** What a call came to: its value, or why it was refused, as one comparable text. */
export type Outcome<A> =
  | { readonly value: A; readonly refused: null }
  | { readonly value: null; readonly refused: string };

/** A refusal as one text: its name, and which rule or thing it was about. */
const textOf = (refusal: Refusal): string => {
  const { _tag } = refusal;
  switch (_tag) {
    case 'NotAllowed':
      return `${_tag}: ${refusal.needs}`;
    case 'NotFound':
      return `${_tag}: ${refusal.what}`;
    case 'Invalid':
      return `${_tag}: ${refusal.rule}`;
    case 'Taken':
      return `${_tag}: ${refusal.by}`;
    default:
      return _tag;
  }
};

export const outcomeOf = async <A>(effect: Effect.Effect<A, Refusal>): Promise<Outcome<A>> => {
  const result = await Effect.runPromise(Effect.result(effect));
  return Result.isSuccess(result)
    ? { value: result.success, refused: null }
    : { value: null, refused: textOf(result.failure) };
};

/** The value of a call that is expected to work. */
export const valueOf = async <A>(effect: Effect.Effect<A, Refusal>): Promise<A> => {
  const outcome = await outcomeOf(effect);
  if (outcome.refused !== null) throw new Error(`refused: ${outcome.refused}`);
  return outcome.value;
};

/** Why a call was refused, or null when it was not. */
export const refusalOf = async (effect: Effect.Effect<unknown, Refusal>): Promise<string | null> =>
  (await outcomeOf(effect)).refused;

export const bodyOf = (bytes: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array> =>
  new Blob([bytes]).stream();

export type TestSinger = BackendClient & {
  readonly id: string;
  readonly email: string;
  readonly token: string;
};

type Profile = {
  readonly googleId: string;
  readonly email: string;
  readonly emailVerified: boolean;
  readonly name: string | null;
  readonly avatarUrl: string | null;
};

const all: readonly Permission[] = ['read', 'append', 'update', 'delete'];

type Options = Pick<NodeBackendOptions, 'ownerEmails' | 'uploadLimits'>;

/** A new choir with nothing in it but what every choir starts with. Gone when the test ends. */
export const newChoir = async (options: Options = {}) => {
  const filesFolder = await mkdtemp(join(tmpdir(), 'prova-files-'));
  const runtime = ManagedRuntime.make(
    nodeBackend({ database: ':memory:', filesFolder, ...options }),
  );
  onTestFinished(async () => {
    await runtime.dispose();
    await rm(filesFolder, { recursive: true });
  });

  // Over the same requests and responses the app's server uses.
  const rpc = backendOver(
    serveBackend({
      ask: (...request) => runtime.runPromise(call(...request)),
      upload: (...request) => runtime.runPromise(upload(...request)),
      openFile: (...request) => runtime.runPromise(openFile(...request)),
    }),
  );
  const visitor = backendClient(rpc, null);

  /** Runs SQL directly, past every rule. Only to arrange what no method can, or to read the result. */
  const sql = (
    strings: TemplateStringsArray,
    ...values: readonly unknown[]
  ): Promise<readonly Readonly<Record<string, unknown>>[]> =>
    runtime.runPromise(
      SqlClient.SqlClient.pipe(
        Effect.flatMap((client) => client<Record<string, unknown>>(strings, ...values)),
      ),
    );

  const signIn = async (profile: Partial<Profile> = {}): Promise<TestSinger> => {
    const email = profile.email ?? `singer-${randomUUID()}@example.test`;
    const { token } = await valueOf(
      visitor.call('signIn', {
        googleId: randomUUID(),
        email,
        emailVerified: true,
        name: 'Test Singer',
        avatarUrl: null,
        ...profile,
      }),
    );
    const client = backendClient(rpc, token);
    const me = await valueOf(client.call('whoAmI'));
    return { ...client, id: me?.id ?? '', email, token };
  };

  /** Gives a Singer a Role holding exactly these Permissions, and answers with its id. */
  const grant = async (singer: Pick<TestSinger, 'id'>, held: readonly Permission[]) => {
    const [role, name] = [randomUUID(), `role-${randomUUID()}`];
    await sql`insert into roles (id, name, name_key) values (${role}, ${name}, ${name})`;
    for (const permission of held) {
      await sql`insert into role_permissions (role_id, permission) values (${role}, ${permission})`;
    }
    await sql`insert into singer_roles (singer_id, role_id) values (${singer.id}, ${role})`;
    return role;
  };

  /** A Singer holding exactly these Permissions; none makes a Pending Singer. */
  const singerHolding = async (...held: readonly Permission[]): Promise<TestSinger> => {
    const singer = await signIn();
    if (held.length > 0) await grant(singer, held);
    return singer;
  };

  const roleNamed = async (name: string): Promise<string> =>
    String((await sql`select id from roles where name = ${name}`)[0]?.['id']);

  const voicePartNamed = async (name: string): Promise<string> =>
    String((await sql`select id from voice_parts where name = ${name}`)[0]?.['id']);

  /** A Singer with the built-in Admin Role, who is not an Owner. */
  const admin = async (): Promise<TestSinger> => {
    const singer = await signIn();
    await sql`insert into singer_roles (singer_id, role_id)
      values (${singer.id}, ${await roleNamed('Admin')})`;
    return singer;
  };

  /** A Singer whose verified email is an owner email. */
  const owner = async (): Promise<TestSinger> => {
    const email = `owner-${randomUUID()}@example.test`;
    await sql`insert into owner_emails (email) values (${email})`;
    return signIn({ email });
  };

  /** Someone who may do everything with the music, to arrange Pieces, files and Events. */
  const librarian = await singerHolding(...all);

  const addPiece = (title = `Piece ${randomUUID()}`, composer = 'Anon') =>
    valueOf(librarian.call('addPiece', { title, composer, notes: '' }));

  const addEvent = (
    pieces: readonly Awaited<ReturnType<typeof addPiece>>[] = [],
    { startsAt = '2027-05-01T18:00:00Z', endsAt = '2027-05-01T20:00:00Z' } = {},
  ) =>
    valueOf(
      librarian.call('addPerformance', {
        name: `Concert ${randomUUID()}`,
        startsAt: new Date(startsAt),
        endsAt: new Date(endsAt),
        venue: '',
        notes: '',
        isMajor: false,
        pieces,
      }),
    );

  return {
    rpc,
    runtime,
    sql,
    visitor,
    librarian,
    signIn,
    grant,
    singerHolding,
    roleNamed,
    voicePartNamed,
    admin,
    owner,
    addPiece,
    addEvent,
    /** The paths of every stored file. */
    storedFiles: async (): Promise<readonly string[]> =>
      (await readdir(filesFolder, { recursive: true })).filter((path) => path.includes('.')),
  };
};
export type Choir = Awaited<ReturnType<typeof newChoir>>;
type PieceId = Awaited<ReturnType<Choir['addPiece']>>;

/** An upload of a Combined Track, or what `extra` makes it. */
export const uploadTrack = (
  singer: BackendClient,
  piece: PieceId,
  extra: Partial<Parameters<BackendClient['upload']>[1]> & {
    readonly voicePart?: string | null;
    readonly kind?: 'part-only' | 'part-predominant' | null;
    readonly durationSeconds?: number | null;
    readonly bytes?: Uint8Array<ArrayBuffer>;
  } = {},
) => {
  const { bytes = silentMp3(1), ...fields } = extra;
  return singer.upload(
    'practice-track',
    {
      piece,
      voicePart: null,
      kind: null,
      label: '',
      durationSeconds: null,
      contentType: 'audio/mpeg',
      size: bytes.byteLength,
      ...fields,
    },
    bodyOf(bytes),
  );
};

export const uploadScore = (
  singer: BackendClient,
  piece: PieceId,
  extra: {
    readonly label?: string;
    readonly makeChoirScore?: boolean;
    readonly contentType?: string;
    readonly size?: number;
    readonly bytes?: Uint8Array<ArrayBuffer>;
  } = {},
) => {
  const { bytes = samplePdf(1), ...fields } = extra;
  return singer.upload(
    'score',
    {
      piece,
      label: 'Full score',
      makeChoirScore: false,
      contentType: 'application/pdf',
      size: bytes.byteLength,
      ...fields,
    },
    bodyOf(bytes),
  );
};
