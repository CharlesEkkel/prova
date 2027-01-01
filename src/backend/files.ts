// The stored files: a private place each host provides, holding files by path. A file is saved once
// and never replaced. Nothing here decides who may do what: backend.ts asks the database first.
import { Context, type Effect } from 'effect';

/** The store did not do it. `cause` is for the log. */
export type FilesFailed = { readonly _tag: 'FilesFailed'; readonly cause: unknown };

export const filesFailed = (cause: unknown): FilesFailed => ({ _tag: 'FilesFailed', cause });

export type NewFile = {
  readonly body: ReadableStream<Uint8Array>;
  /** Exactly how many bytes `body` must have. */
  readonly size: number;
  readonly contentType: string;
};

export class Files extends Context.Service<
  Files,
  {
    /** Stores a whole file, or nothing: it fails if `body` ends early, runs over or breaks. */
    readonly save: (path: string, file: NewFile) => Effect.Effect<void, FilesFailed>;
    /** `length` bytes from `offset`, or null when there is no such file. */
    readonly read: (
      path: string,
      range: { readonly offset: number; readonly length: number },
    ) => Effect.Effect<ReadableStream<Uint8Array> | null, FilesFailed>;
    /** Removes files; one that is not there is not an error. */
    readonly remove: (paths: readonly string[]) => Effect.Effect<void, FilesFailed>;
  }
>()('prova/Files') {}
