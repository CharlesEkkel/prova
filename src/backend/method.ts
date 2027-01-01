// What a backend method is. Each one says who may call it, and the dispatcher checks that before the
// method runs, so a method cannot forget to. See ADR 0005.
import { Effect, type Schema } from 'effect';
import type { SqlClient, SqlError } from 'effect/sql';
import type { Permission } from '../lib/core/permissions';
import { NotAllowed, type Refusal } from './refusals';
import type { Caller } from './sessions';
import type { UploadLimits } from './upload-limits';

/** Who may call a method: a Singer holding this Permission, anyone signed in, or anyone at all. */
export type Access = Permission | 'signed-in' | 'anyone';

type CallerFor<A extends Access> = A extends 'anyone' ? Caller | null : Caller;

export type MethodServices = SqlClient.SqlClient | UploadLimits;

export type Method<A extends Access, Input, Output> = {
  readonly access: A;
  readonly input: Schema.ConstraintDecoder<Input>;
  /** Runs in one transaction with the access check, so what was checked still holds when it writes. */
  readonly run: (
    input: Input,
    caller: CallerFor<A>,
    token: string | null,
  ) => Effect.Effect<Output, Refusal | SqlError.SqlError, MethodServices>;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- a table of methods holds many input and caller types; `method` checks each one where it is written */
/** A method of any kind, as the dispatcher sees it: it checks the access and input before `run`. */
export type AnyMethod = {
  readonly access: Access;
  readonly input: Schema.ConstraintDecoder<unknown>;
  readonly run: (
    input: any,
    caller: any,
    token: string | null,
  ) => ReturnType<Method<'read', unknown, unknown>['run']>;
};
/* eslint-enable @typescript-eslint/no-explicit-any -- as above */

export const method = <const A extends Access, Input, Output>(
  definition: Method<A, Input, Output>,
): Method<A, Input, Output> => definition;

/** For a rule that needs a further Permission part-way, such as replacing the choir score. */
export const requirePermission = (
  { permissions }: Caller,
  needs: Permission,
): Effect.Effect<void, NotAllowed> =>
  permissions.includes(needs) ? Effect.void : Effect.fail(new NotAllowed({ needs }));
