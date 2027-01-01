// The backend on Cloudflare, as a Worker of its own. The app's Worker calls `Backend` through a
// service binding; the choir's database is one Durable Object behind it, which only this Worker can
// reach, and the files are in a private R2 bucket. See ADR 0005.
import { DurableObject, WorkerEntrypoint } from 'cloudflare:workers';
import { SqliteClient } from '@effect/sql-sqlite-do';
import { Effect, Layer, ManagedRuntime } from 'effect';
import { call, Database, openFile, upload } from '../../backend';
import { prepareDatabase } from '../../database';
import { dispatch, type Reply } from '../../dispatch';
import { serveBackend } from '../../http';
import { everyMethod, type EveryMethod } from '../../methods';
import type { Files } from '../../files';
import { UploadLimits, uploadLimitsFrom } from '../../upload-limits';
import { bucketFiles } from './files';

export type Env = {
  readonly CHOIR: DurableObjectNamespace<ChoirDatabase>;
  readonly FILES: R2Bucket;
  /** Where the database is created, and only then: moving it later needs a new one. */
  readonly LOCATION_HINT?: DurableObjectLocationHint;
  /** Separated by commas or spaces. Without it the owner list stays as it is; empty clears it. */
  readonly OWNER_EMAILS?: string;
  readonly PUBLIC_UPLOAD_LIMIT_MIB?: string;
  readonly PUBLIC_SCORE_UPLOAD_LIMIT_MIB?: string;
};

const ownerEmailsIn = (setting: string | undefined): readonly string[] | null =>
  setting === undefined ? null : setting.split(/[\s,]+/).filter((email) => email !== '');

/** The one choir's database. */
export class ChoirDatabase extends DurableObject<Env> {
  readonly #runtime;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.#runtime = ManagedRuntime.make(
      Layer.merge(
        SqliteClient.layer({ storage: ctx.storage }),
        Layer.succeed(
          UploadLimits,
          uploadLimitsFrom({
            track: env.PUBLIC_UPLOAD_LIMIT_MIB,
            score: env.PUBLIC_SCORE_UPLOAD_LIMIT_MIB,
          }),
        ),
      ),
    );
    // Nothing is answered until the database is up to date.
    void ctx.blockConcurrencyWhile(() =>
      this.#runtime.runPromise(prepareDatabase(ownerEmailsIn(env.OWNER_EMAILS))),
    );
  }

  ask(name: keyof EveryMethod, token: string | null, input: unknown): Promise<Reply> {
    return this.#runtime.runPromise(dispatch(everyMethod[name], token, input));
  }
}

/** What the app's Worker may call, through a service binding. It has no public address. */
export default class Backend extends WorkerEntrypoint<Env> {
  override fetch(request: Request): Promise<Response> {
    const { CHOIR, FILES, LOCATION_HINT = 'oc' } = this.env;
    const choir = CHOIR.getByName('choir', { locationHint: LOCATION_HINT });
    const database = Layer.succeed(Database, {
      call: (name, token, input) =>
        // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- Cloudflare's types cannot follow an `unknown` through a call between objects
        Effect.tryPromise(async () => (await choir.ask(name, token, input)) as Reply),
    });
    const services = Layer.merge(database, bucketFiles(FILES));
    const run = (effect: Effect.Effect<Reply, never, Database | Files>) =>
      Effect.runPromise(Effect.provide(effect, services));
    return serveBackend({
      ask: (...asked) => run(call(...asked)),
      upload: (...asked) => run(upload(...asked)),
      openFile: (...asked) => run(openFile(...asked)),
    })(request);
  }
}
