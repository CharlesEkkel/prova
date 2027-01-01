// Shell: signing in with Google (OpenID Connect, authorization code with PKCE). Google says who the
// person is; the backend then starts their session.
import type { Cookies } from '@sveltejs/kit';
import { Data, Effect, Schema } from 'effect';
import * as oauth from 'oauth4webapi';
import { paths, signInErrorParam } from '../core/paths';
import type { MethodInput } from '../../backend/client';

/** The choir's OAuth client at Google. */
export type GoogleClient = { readonly clientId: string; readonly clientSecret: string };

/** Google's own published addresses, written here so that a sign-in does not start by asking for them. */
const google: oauth.AuthorizationServer = {
  issuer: 'https://accounts.google.com',
  authorization_endpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  token_endpoint: 'https://oauth2.googleapis.com/token',
};

/** Where Google's sign-in screen is; the only place the sign-in action may send a person off-site. */
export const googleOrigin = google.issuer;

/** The person turned back at Google's screen. */
export class SignInCancelled extends Data.TaggedError('SignInCancelled') {}
/** Anything else that stopped a sign-in. */
export class SignInFailed extends Data.TaggedError('SignInFailed')<{ readonly cause: unknown }> {}

/** Why sign-in did not finish, as carried back to the sign-in screen in `?error=`. */
export type SignInProblem = 'cancelled' | 'failed';

export const signInProblemOf = ({ _tag }: SignInCancelled | SignInFailed): SignInProblem =>
  _tag === 'SignInCancelled' ? 'cancelled' : 'failed';

/** Reads the sign-in screen's problem: none, a known one, or anything else counted as `failed`. */
export const signInProblemFrom = (query: URLSearchParams): SignInProblem | null => {
  const raw = query.get(signInErrorParam);
  if (raw === null) return null;
  return raw === 'cancelled' ? raw : 'failed';
};

/** What a sign-in that has been started must be finished with, kept in the browser meanwhile. */
const Attempt = Schema.Struct({
  state: Schema.NonEmptyString,
  nonce: Schema.NonEmptyString,
  verifier: Schema.NonEmptyString,
});
export type Attempt = typeof Attempt.Type;

const redirectUri = (origin: string): string => `${origin}${paths.authCallback}`;

/** Google's sign-in screen for a fresh attempt, which sends the person back to `origin`. */
export const startGoogleSignIn = async (
  { clientId }: Pick<GoogleClient, 'clientId'>,
  origin: string,
): Promise<{ readonly url: string; readonly attempt: Attempt }> => {
  const attempt: Attempt = {
    state: oauth.generateRandomState(),
    nonce: oauth.generateRandomNonce(),
    verifier: oauth.generateRandomCodeVerifier(),
  };
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(origin),
    response_type: 'code',
    scope: 'openid email profile',
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge: await oauth.calculatePKCECodeChallenge(attempt.verifier),
    code_challenge_method: 'S256',
  });
  return { url: `${google.issuer}/o/oauth2/v2/auth?${query.toString()}`, attempt };
};

const Claims = Schema.Struct({
  sub: Schema.NonEmptyString,
  // Google always reports one; a Singer without an email is not one Prova can show or reach.
  email: Schema.NonEmptyString,
  email_verified: Schema.optionalKey(Schema.Boolean),
  name: Schema.optionalKey(Schema.String),
  picture: Schema.optionalKey(Schema.String),
});

/** Swaps the one-time code for what Google vouches for, checking the state, PKCE and nonce. */
const claimsFor = async (
  { clientId, clientSecret }: GoogleClient,
  { state, nonce, verifier }: Attempt,
  callback: URL,
  fetch: typeof globalThis.fetch,
): Promise<unknown> => {
  const client: oauth.Client = { client_id: clientId };
  const reply = oauth.validateAuthResponse(google, client, callback, state);
  const response = await oauth.authorizationCodeGrantRequest(
    google,
    client,
    oauth.ClientSecretPost(clientSecret),
    reply,
    redirectUri(callback.origin),
    verifier,
    { [oauth.customFetch]: (url, init) => fetch(url, init) },
  );
  const tokens = await oauth.processAuthorizationCodeResponse(google, client, response, {
    expectedNonce: nonce,
    requireIdToken: true,
  });
  return oauth.getValidatedIdTokenClaims(tokens);
};

/** Turns Google's reply into who the person is, or says why sign-in did not finish. */
export const finishGoogleSignIn = (
  client: GoogleClient,
  attempt: Attempt | null,
  callback: URL,
  fetch: typeof globalThis.fetch = globalThis.fetch,
): Effect.Effect<MethodInput<'signIn'>, SignInCancelled | SignInFailed> =>
  Effect.gen(function* () {
    if (callback.searchParams.get('error') === 'access_denied') return yield* new SignInCancelled();
    if (attempt === null) return yield* new SignInFailed({ cause: 'no sign-in was started here' });
    const claims = yield* Effect.tryPromise({
      try: () => claimsFor(client, attempt, callback, fetch),
      catch: (cause) => new SignInFailed({ cause }),
    });
    const person = yield* Schema.decodeUnknownEffect(Claims)(claims).pipe(
      Effect.mapError((cause) => new SignInFailed({ cause })),
    );
    return {
      googleId: person.sub,
      email: person.email,
      emailVerified: person.email_verified ?? false,
      name: person.name ?? null,
      avatarUrl: person.picture ?? null,
    };
  });

const attemptCookie = 'prova-sign-in';
const attemptCookieOptions = {
  path: paths.authCallback,
  httpOnly: true,
  secure: true,
  sameSite: 'lax',
  maxAge: 600,
} as const;

const AttemptJson = Schema.fromJsonString(Attempt);
const readAttempt = Schema.decodeUnknownOption(AttemptJson);

export const keepAttempt = (cookies: Pick<Cookies, 'set'>, attempt: Attempt): void => {
  cookies.set(attemptCookie, JSON.stringify(attempt), attemptCookieOptions);
};

/** The attempt this browser started, which can be finished only once. */
export const takeAttempt = (cookies: Pick<Cookies, 'get' | 'delete'>): Attempt | null => {
  const attempt = readAttempt(cookies.get(attemptCookie));
  cookies.delete(attemptCookie, attemptCookieOptions);
  return attempt._tag === 'Some' ? attempt.value : null;
};
