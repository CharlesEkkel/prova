// Shell: form actions. A command reads its form once, here, and asks the backend; whatever it is
// refused with stays a typed error until `action` turns it into the message the page shows.
import { fail, type ActionFailure } from '@sveltejs/kit';
import { Effect, Result, Schema, type Layer } from 'effect';
import { Invalid, type Refusal } from '../../backend/refusals';
import type { Services } from './backend';
import type { MessageFor } from './messages';

export type Command<A = unknown> = (request: Request) => Effect.Effect<A, Refusal, Services>;

/**
 * Decodes the form in `request`. A field that repeats is named in `lists`: `{ pieces: 'piece' }`
 * gathers every `piece` into `pieces`.
 */
const readForm = <A>(
  schema: Schema.ConstraintDecoder<A>,
  lists: Readonly<Record<string, string>>,
  request: Request,
): Effect.Effect<A, Invalid> =>
  Effect.tryPromise(() => request.formData()).pipe(
    Effect.flatMap((form) =>
      Schema.decodeUnknownEffect(schema)({
        ...Object.fromEntries(form),
        ...Object.fromEntries(
          Object.entries(lists).map(([field, name]) => [field, form.getAll(name)]),
        ),
      }),
    ),
    Effect.mapError(() => new Invalid({ rule: 'input' })),
  );

/** A command that reads its form as `schema`, then does `run` with what it said. */
export const command =
  <Input, A>(
    schema: Schema.ConstraintDecoder<Input>,
    run: (input: Input) => Effect.Effect<A, Refusal, Services>,
    lists: Readonly<Record<string, string>> = {},
  ): Command<A> =>
  (request) =>
    readForm(schema, lists, request).pipe(Effect.flatMap(run));

type ActionEvent = {
  readonly locals: { readonly services: Layer.Layer<Services> };
  readonly request: Request;
};
export type Refused = ActionFailure<{ readonly problem: string }>;

const done = () => ({ ok: true }) as const;

/** A command as a form action: what `answer` makes of its value, or a refusal with its message. */
export function action(
  command: Command,
  messageFor: MessageFor,
): (event: ActionEvent) => Promise<{ readonly ok: true } | Refused>;
export function action<A, B>(
  command: Command<A>,
  messageFor: MessageFor,
  answer: (value: A) => B,
): (event: ActionEvent) => Promise<B | Refused>;
export function action(
  command: Command,
  messageFor: MessageFor,
  answer: (value: unknown) => unknown = done,
) {
  return async ({ locals, request }: ActionEvent): Promise<unknown> => {
    const outcome = await Effect.runPromise(
      Effect.result(Effect.provide(command(request), locals.services)),
    );
    return Result.isSuccess(outcome)
      ? answer(outcome.success)
      : fail(400, { problem: messageFor(outcome.failure) });
  };
}
