// The one way into the database. For every call it works out the Singer from the session, checks
// they may make it, reads the input and runs the method, all in one transaction.
import { Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import type { AnyMethod, MethodServices } from './method';
import { BackendFailed, Invalid, NotAllowed, NotSignedIn, Refusal } from './refusals';
import { callerOf, type Caller } from './sessions';

/** An answer as it crosses between Workers: the value, or the refusal as plain data. */
export type Reply =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly refusal: typeof Refusal.Encoded };

const isRefusal = Schema.is(Refusal);
const encodeRefusal = Schema.encodeSync(Refusal);

/** Refuses unless `caller` may use a method with this access. */
const checkAccess = (
  access: AnyMethod['access'],
  caller: Caller | null,
): Effect.Effect<void, NotSignedIn | NotAllowed> => {
  if (access === 'anyone') return Effect.void;
  if (caller === null) return Effect.fail(new NotSignedIn());
  if (access === 'signed-in' || caller.permissions.includes(access)) return Effect.void;
  return Effect.fail(new NotAllowed({ needs: access }));
};

/** An Effect's outcome as a reply. Anything but a refusal is logged here and says only that it failed. */
export const replyOf = <R>(
  effect: Effect.Effect<unknown, unknown, R>,
): Effect.Effect<Reply, never, R> =>
  effect.pipe(
    Effect.map((value): Reply => ({ ok: true, value })),
    Effect.tapCause((cause) =>
      cause.reasons.every((reason) => reason._tag === 'Fail' && isRefusal(reason.error))
        ? Effect.void
        : Effect.logError('a backend call failed', cause),
    ),
    Effect.catchCause((cause) => {
      const [reason] = cause.reasons;
      const refusal =
        reason?._tag === 'Fail' && isRefusal(reason.error) ? reason.error : new BackendFailed();
      return Effect.succeed<Reply>({ ok: false, refusal: encodeRefusal(refusal) });
    }),
  );

/** Calls `method` as whoever holds the session `token`. */
export const dispatch = (
  { access, input: schema, run }: AnyMethod,
  token: string | null,
  input: unknown,
): Effect.Effect<Reply, never, MethodServices> =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* sql.withTransaction(
      Effect.gen(function* () {
        const caller = yield* callerOf(token);
        yield* checkAccess(access, caller);
        const decoded: unknown = yield* Schema.decodeUnknownEffect(schema)(input).pipe(
          Effect.mapError(() => new Invalid({ rule: 'input' })),
        );
        return yield* run(decoded, caller, token);
      }),
    );
  }).pipe(replyOf);
