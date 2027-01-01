import { redirect } from '@sveltejs/kit';
import { safeNextPath } from '../../lib/core/gate';
import { actionPath, formActions, nextParam, pathWithNext } from '../../lib/core/paths';
import { destinationCookie, destinationCookieOptions } from '../../lib/shell/destination-cookie';
import {
  googleOrigin,
  keepAttempt,
  signInProblemFrom,
  startGoogleSignIn,
  type SignInProblem,
} from '../../lib/shell/google';
import { host } from '../../lib/shell/host';
import type { Actions, PageServerLoad } from './$types';

// Never the provider's own error text.
const signInProblemMessages: Readonly<Record<SignInProblem, string>> = {
  cancelled: 'Sign-in was cancelled. Try again when you are ready.',
  failed: 'We could not sign you in with Google. Please try again.',
};

export const load: PageServerLoad = ({ url }) => {
  const problem = signInProblemFrom(url.searchParams);
  return {
    problem: problem === null ? null : signInProblemMessages[problem],
    googleAction: pathWithNext(
      actionPath(formActions.signIn.google),
      safeNextPath(url.searchParams.get(nextParam)),
    ),
  };
};

export const actions: Actions = {
  [formActions.signIn.google]: async ({ url, cookies }) => {
    cookies.set(
      destinationCookie,
      safeNextPath(url.searchParams.get(nextParam)),
      destinationCookieOptions,
    );

    const { url: googleUrl, attempt } = await startGoogleSignIn(host.google(), url.origin);
    keepAttempt(cookies, attempt);
    redirect(303, googleUrl, { external: [googleOrigin] });
  },
};
