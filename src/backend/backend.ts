// The backend as the app sees it: calls, uploads and opened files. It sits in front of the database
// and the stored files, which nothing else can reach. Hosts provide those two; see hosts/.
import { Context, Effect, Schema } from 'effect';
import { acceptedAudio, acceptedScores } from '../lib/core/upload-rules';
import { byteRangeOf } from './byte-range';
import { replyOf, type Reply } from './dispatch';
import { Files } from './files';
import type { EveryMethod, Methods } from './methods';
import { isMethodName } from './methods';
import type { FileOf } from './methods/files';
import { Invalid, NotFound, Refusal } from './refusals';

type InputOf<M> = M extends { readonly input: Schema.ConstraintDecoder<infer Input> }
  ? Input
  : never;
type OutputOf<M> = M extends {
  readonly run: (...request: never) => Effect.Effect<infer Output, unknown, unknown>;
}
  ? Output
  : never;

/** What a method of this name takes, and what it answers. */
export type MethodInput<Name extends keyof EveryMethod> = InputOf<EveryMethod[Name]>;
export type MethodOutput<Name extends keyof EveryMethod> = OutputOf<EveryMethod[Name]>;

/** The choir's database, wherever it runs: a call by name that is always answered with a reply. */
export class Database extends Context.Service<
  Database,
  {
    readonly call: (
      name: keyof EveryMethod,
      token: string | null,
      input: unknown,
    ) => Effect.Effect<Reply, unknown>;
  }
>()('prova/Database') {}

/** What can be uploaded, by kind. */
export type Uploads = {
  readonly 'practice-track': MethodInput<'prepareTrack'>;
  readonly score: MethodInput<'prepareScore'>;
};
export type UploadKind = keyof Uploads;

/** A stored file, or the part of it that was asked for. */
export type OpenedFile = {
  readonly body: ReadableStream<Uint8Array>;
  readonly contentType: string;
  /** The size of the whole file. */
  readonly size: number;
  /** The part sent, or null when it is the whole file. */
  readonly range: { readonly start: number; readonly end: number } | null;
  /** Changes only with the file, and a stored file never changes. */
  readonly etag: string;
};

/** The backend as a host offers it: plain values and streams in and out. See http.ts for the wire. */
export type BackendRpc = {
  /** Calls a method by name. */
  readonly ask: (name: string, token: string | null, input: unknown) => Promise<Reply>;
  readonly upload: (
    kind: UploadKind,
    token: string | null,
    input: unknown,
    body: ReadableStream<Uint8Array>,
  ) => Promise<Reply>;
  readonly openFile: (
    token: string | null,
    file: FileOf,
    rangeHeader: string | null,
  ) => Promise<Reply>;
};

const decodeRefusal = Schema.decodeUnknownEffect(Refusal);

/** The value of a reply, or its refusal as the error it was. */
export const valueOf = (reply: Reply): Effect.Effect<unknown, Refusal> =>
  reply.ok
    ? Effect.succeed(reply.value)
    : decodeRefusal(reply.refusal).pipe(Effect.orDie, Effect.flatMap(Effect.fail));

/** Calls one of the database's methods, by name, with its own input and output types. */
const askDatabase = <Name extends keyof EveryMethod>(
  name: Name,
  token: string | null,
  input: unknown,
) =>
  Effect.gen(function* () {
    const value = yield* valueOf(yield* (yield* Database).call(name, token, input));
    // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the database ran this very method, whose output type this is
    return value as MethodOutput<Name>;
  });

/** Removes files nothing refers to any more. A failure leaves a stray file, which is only logged. */
const removeStrayFiles = (paths: readonly string[]) =>
  Effect.gen(function* () {
    if (paths.length > 0) yield* (yield* Files).remove(paths);
  }).pipe(Effect.catchCause((cause) => Effect.logWarning('stray files were left', paths, cause)));

/** The methods that answer with files nothing refers to any more. */
const leavesFiles = [
  'deletePiece',
  'deletePracticeTrack',
  'deleteScore',
] as const satisfies readonly {
  [Name in keyof Methods]: MethodOutput<Name> extends readonly string[] ? Name : never;
}[keyof Methods][];

/** Calls one of the methods the app may call. */
export const call = (name: string, token: string | null, input: unknown) =>
  Effect.gen(function* () {
    if (!isMethodName(name)) return yield* new Invalid({ rule: 'input' });
    const deleting = leavesFiles.find((candidate) => candidate === name);
    if (deleting === undefined) return yield* askDatabase(name, token, input);
    yield* removeStrayFiles(yield* askDatabase(deleting, token, input));
    return undefined;
  }).pipe(replyOf);

/**
 * Stores an upload: checks it, saves the file, then records it. The record comes last, so a failure
 * in between leaves at most a stray file and never a track or Score with no file.
 */
export const upload = (
  kind: UploadKind,
  token: string | null,
  input: unknown,
  body: ReadableStream<Uint8Array>,
) =>
  Effect.gen(function* () {
    const files = yield* Files;
    const isTrack = kind === 'practice-track';
    const { id, path } = yield* isTrack
      ? askDatabase('prepareTrack', token, input)
      : askDatabase('prepareScore', token, input);
    // `prepare…` has just checked these two.
    const { size, contentType } = yield* Schema.decodeUnknownEffect(Sent)(input);
    yield* files.save(path, { body, size, contentType }).pipe(
      Effect.tapError(({ cause }) => Effect.logWarning('an upload was not stored', cause)),
      Effect.mapError(() => new Invalid({ rule: 'incomplete' })),
    );
    yield* askDatabase(isTrack ? 'recordTrack' : 'recordScore', token, {
      id,
      path,
      upload: input,
    }).pipe(
      // A refusal says nothing was recorded. After any other failure it may have been, so the file stays.
      Effect.tapError((error) => (isRefused(error) ? removeStrayFiles([path]) : Effect.void)),
    );
    return id;
  }).pipe(
    Effect.onError(() => Effect.ignore(Effect.promise(() => discard(body)))),
    replyOf,
  );

const Sent = Schema.Struct({ size: Schema.Int, contentType: Schema.String });

const isRefusal = Schema.is(Refusal);
const isRefused = (error: unknown): boolean => isRefusal(error) && error._tag !== 'BackendFailed';

/**
 * Takes in and throws away the file of a refused upload. Letting go of it instead would cut the
 * sender's connection while they are still sending, and they might never hear why it was refused.
 */
const discard = async (body: ReadableStream<Uint8Array>): Promise<void> => {
  if (!body.locked) await body.pipeTo(new WritableStream()).catch(() => undefined);
};

const contentTypeOf = (path: string): string =>
  [...acceptedAudio, ...acceptedScores].find(({ extension }) => path.endsWith(`.${extension}`))
    ?.contentType ?? 'application/octet-stream';

/** Opens a Practice Track's or Score's file, or the part of it a `Range` header asks for. */
export const openFile = (token: string | null, file: FileOf, rangeHeader: string | null) =>
  Effect.gen(function* () {
    const { path, size } = yield* askDatabase('locateFile', token, file);
    const range = byteRangeOf(rangeHeader, size);
    if (range === 'outside') return yield* new Invalid({ rule: 'range' });
    const wanted =
      range === null
        ? { offset: 0, length: size }
        : { offset: range.start, length: range.end - range.start + 1 };
    const body = yield* (yield* Files).read(path, wanted);
    if (body === null) {
      yield* Effect.logError('a stored file is missing', path);
      return yield* new NotFound({
        what: file.kind === 'practice-track' ? 'Practice Track' : 'Score',
      });
    }
    const opened: OpenedFile = {
      body,
      contentType: contentTypeOf(path),
      size,
      range,
      etag: `"${file.id}"`,
    };
    return opened;
  }).pipe(replyOf);
