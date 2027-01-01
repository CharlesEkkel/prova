// The backend on Node: SQLite in a file (or in memory) and stored files in a folder. For tests and
// development; the supported way to deploy is hosts/cloudflare.
import { SqliteClient } from '@effect/sql-sqlite-node';
import { Effect, Layer, ManagedRuntime } from 'effect';
import { call, Database, openFile, upload, type BackendRpc } from '../../backend';
import { prepareDatabase } from '../../database';
import { dispatch } from '../../dispatch';
import { everyMethod } from '../../methods';
import { UploadLimits, uploadLimitsFrom } from '../../upload-limits';
import { folderFiles } from './files';

export type NodeBackendOptions = {
  /** A file, or `:memory:`. */
  readonly database: string;
  readonly filesFolder: string;
  readonly ownerEmails?: readonly string[];
  readonly uploadLimits?: Parameters<typeof uploadLimitsFrom>[0];
};

/** Everything the backend runs on here, with its database ready to use. */
export const nodeBackend = (options: NodeBackendOptions) => {
  const services = Layer.merge(
    SqliteClient.layer({ filename: options.database }),
    Layer.succeed(UploadLimits, uploadLimitsFrom(options.uploadLimits ?? {})),
  );
  return Layer.effect(
    Database,
    Effect.gen(function* () {
      yield* prepareDatabase(options.ownerEmails ?? null);
      const context = yield* Effect.context<Layer.Success<typeof services>>();
      return {
        call: (name, token, input) =>
          dispatch(everyMethod[name], token, input).pipe(Effect.provideContext(context)),
      };
    }),
  ).pipe(Layer.provideMerge(services), Layer.merge(folderFiles(options.filesFolder)));
};

export type NodeBackend = BackendRpc & { readonly close: () => Promise<void> };

export const openNodeBackend = async (options: NodeBackendOptions): Promise<NodeBackend> => {
  const runtime = ManagedRuntime.make(nodeBackend(options));
  // Opens it now, so a database that cannot be prepared fails here and not at the first call.
  await runtime.runPromise(Effect.void);
  return {
    ask: (...request) => runtime.runPromise(call(...request)),
    upload: (...request) => runtime.runPromise(upload(...request)),
    openFile: (...request) => runtime.runPromise(openFile(...request)),
    close: () => runtime.dispose(),
  };
};
