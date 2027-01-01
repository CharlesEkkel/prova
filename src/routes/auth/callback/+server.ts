// Google sends the person back here with a one-time code, which becomes their session.
import { redirect, type RequestHandler } from '@sveltejs/kit';
import { Effect, Result } from 'effect';
import { safeNextPath } from '../../../lib/core/gate';
import { signInErrorPath } from '../../../lib/core/paths';
import { ask } from '../../../lib/shell/backend';
import { destinationCookie, destinationCookieOptions } from '../../../lib/shell/destination-cookie';
import { finishGoogleSignIn, signInProblemOf, takeAttempt } from '../../../lib/shell/google';
import { host } from '../../../lib/shell/host';
import { setSessionCookie } from '../../../lib/shell/session-cookie';

export const GET: RequestHandler = async ({ url, locals, cookies }) => {
  const destination = safeNextPath(cookies.get(destinationCookie) ?? null);
  cookies.delete(destinationCookie, destinationCookieOptions);

  const outcome = await Effect.runPromise(
    finishGoogleSignIn(host.google(), takeAttempt(cookies), url).pipe(
      Effect.tapError((problem) => Effect.logWarning('a Google sign-in did not finish', problem)),
      Effect.mapError(signInProblemOf),
      Effect.flatMap((person) =>
        ask('signIn', person).pipe(Effect.mapError(() => 'failed' as const)),
      ),
      Effect.result,
      Effect.provide(locals.services),
    ),
  );
  if (Result.isFailure(outcome)) redirect(303, signInErrorPath(outcome.failure, destination));
  setSessionCookie(cookies, outcome.success.token);
  redirect(303, destination);
};
