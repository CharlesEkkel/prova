// The half of dev-sign-in.ts that uses the app's own modules, which Vite loads when it is needed.
import { Effect } from 'effect';
import { backendClient } from '../src/backend/client';
import { backendOver } from '../src/backend/http';
import { sessionCookie } from '../src/lib/shell/session-cookie';

/** The cookie header for a new session as the person with this email. */
export const signIn = async (
  origin: string,
  email: string,
  name: string | null,
): Promise<string> => {
  const backend = backendClient(
    backendOver((request) => fetch(request), origin),
    null,
  );
  const { token } = await Effect.runPromise(
    backend.call('signIn', {
      googleId: `dev:${email}`,
      email,
      emailVerified: true,
      name,
      avatarUrl: null,
    }),
  );
  return `${sessionCookie}=${token}; Path=/; HttpOnly; SameSite=Lax`;
};
