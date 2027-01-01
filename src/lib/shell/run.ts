// Thin adapter: hooks and routes run shell Effects through these, with the request's services, and
// get plain results back.
import { Effect, type Layer } from 'effect';
import type { Services } from './backend';

/** The Effect's value, or null when it fails. */
export const valueOrNull = <A, E>(
  services: Layer.Layer<Services>,
  effect: Effect.Effect<A, E, Services>,
): Promise<A | null> =>
  Effect.runPromise(
    effect.pipe(
      Effect.orElseSucceed(() => null),
      Effect.provide(services),
    ),
  );
