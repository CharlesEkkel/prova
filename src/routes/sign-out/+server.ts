// Ends this device's session only, then back to the sign-in screen.
import { redirect, type RequestHandler } from '@sveltejs/kit';
import { paths } from '../../lib/core/paths';
import { ask } from '../../lib/shell/backend';
import { valueOrNull } from '../../lib/shell/run';
import { clearSessionCookie } from '../../lib/shell/session-cookie';

export const POST: RequestHandler = async ({ locals, cookies }) => {
  // Even if the backend could not be told, this device no longer holds the session.
  await valueOrNull(locals.services, ask('signOut'));
  clearSessionCookie(cookies);
  redirect(303, paths.signIn);
};
