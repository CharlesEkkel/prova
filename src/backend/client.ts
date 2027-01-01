// How the app talks to the backend: typed calls over whatever carries them, failing with the same
// refusals the backend raised.
import { Effect } from 'effect';
import {
  valueOf,
  type BackendRpc,
  type MethodInput,
  type MethodOutput,
  type OpenedFile,
  type UploadKind,
  type Uploads,
} from './backend';
import type { Reply } from './dispatch';
import type { Methods } from './methods';
import type { FileOf } from './methods/files';
import { BackendFailed, type Refusal } from './refusals';

export type { BackendRpc, FileOf, MethodInput, MethodOutput, OpenedFile, UploadKind, Uploads };
export type MethodName = keyof Methods;

/** Left out when a method takes nothing. */
export type InputArguments<Input> = [Input] extends [undefined]
  ? readonly []
  : readonly [input: Input];

/** The backend, as the Singer holding one session (or no one, without a token) may use it. */
export type BackendClient = {
  readonly call: <Name extends keyof Methods>(
    name: Name,
    ...input: InputArguments<MethodInput<Name>>
  ) => Effect.Effect<MethodOutput<Name>, Refusal>;
  /** Stores a file as a new Practice Track or Score, and answers with its id. */
  readonly upload: <Kind extends UploadKind>(
    kind: Kind,
    input: Uploads[Kind],
    body: ReadableStream<Uint8Array>,
  ) => Effect.Effect<string, Refusal>;
  /** A stored file, or the part of it `rangeHeader` asks for. */
  readonly openFile: (
    file: FileOf,
    rangeHeader: string | null,
  ) => Effect.Effect<OpenedFile, Refusal>;
};

/** The reply to a request, as its value or refusal. A backend that cannot be reached has failed. */
const ask = (request: () => Promise<Reply>): Effect.Effect<unknown, Refusal> =>
  Effect.tryPromise(request).pipe(
    Effect.tapError(({ cause }) => Effect.logError('the backend could not be reached', cause)),
    Effect.mapError(() => new BackendFailed()),
    Effect.flatMap(valueOf),
  );

/* eslint-disable @typescript-eslint/consistent-type-assertions -- the backend is built from the same method table as these types, and each method decodes what it reads */
export const backendClient = (rpc: BackendRpc, token: string | null): BackendClient => ({
  call: <Name extends keyof Methods>(name: Name, ...[input]: readonly unknown[]) =>
    ask(() => rpc.ask(name, token, input)) as Effect.Effect<MethodOutput<Name>, Refusal>,
  upload: (kind, input, body) =>
    ask(() => rpc.upload(kind, token, input, body)) as Effect.Effect<string, Refusal>,
  openFile: (file, rangeHeader) =>
    ask(() => rpc.openFile(token, file, rangeHeader)) as Effect.Effect<OpenedFile, Refusal>,
});
/* eslint-enable @typescript-eslint/consistent-type-assertions -- as above */
