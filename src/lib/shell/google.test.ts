// Signing in with Google, against a stand-in for its token endpoint.
import { Effect, Result } from 'effect';
import { calculatePKCECodeChallenge } from 'oauth4webapi';
import { describe, expect, it } from 'vitest';
import { finishGoogleSignIn, startGoogleSignIn, type Attempt } from './google';

const client = { clientId: 'choir-client', clientSecret: 'choir-secret' };
const origin = 'https://prova.test';

const encoded = (value: unknown): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

/** A token endpoint that vouches for Ada, and keeps what it was sent. */
const googleSaying = (nonce: string, claims: Readonly<Record<string, unknown>> = {}) => {
  const sent: URLSearchParams[] = [];
  const now = Math.floor(Date.now() / 1000);
  const idToken = [
    encoded({ alg: 'RS256', kid: 'k' }),
    encoded({
      iss: 'https://accounts.google.com',
      aud: client.clientId,
      sub: 'google-ada',
      iat: now,
      exp: now + 3600,
      nonce,
      email: 'ada@example.test',
      email_verified: true,
      name: 'Ada',
      picture: 'https://example.test/ada.png',
      ...claims,
    }),
    Buffer.from('signature').toString('base64url'),
  ].join('.');
  const fetch: typeof globalThis.fetch = (_url, init) => {
    sent.push(new URLSearchParams(init?.body instanceof URLSearchParams ? init.body : ''));
    return Promise.resolve(
      Response.json({
        access_token: 'a',
        token_type: 'Bearer',
        expires_in: 3600,
        id_token: idToken,
      }),
    );
  };
  return { fetch, sent };
};

const callback = (query: Readonly<Record<string, string>>): URL =>
  new URL(`/auth/callback?${new URLSearchParams(query).toString()}`, origin);

const finish = async (
  attempt: Attempt | null,
  query: Readonly<Record<string, string>>,
  google: ReturnType<typeof googleSaying>,
) => {
  const outcome = await Effect.runPromise(
    Effect.result(finishGoogleSignIn(client, attempt, callback(query), google.fetch)),
  );
  return Result.isSuccess(outcome) ? outcome.success : outcome.failure._tag;
};

describe('signing in with Google', () => {
  it('sends the person to Google with the challenge for a verifier it keeps to itself', async () => {
    const { url, attempt } = await startGoogleSignIn(client, origin);

    const { searchParams } = new URL(url);
    expect(searchParams.get('code_challenge')).toBe(
      await calculatePKCECodeChallenge(attempt.verifier),
    );
    expect(searchParams.get('client_id')).toBe(client.clientId);
    expect(searchParams.get('state')).toBe(attempt.state);
    expect(url).not.toContain(attempt.verifier);
  });

  it('swaps the code, with its verifier, for who the person is', async () => {
    const { attempt } = await startGoogleSignIn(client, origin);
    const google = googleSaying(attempt.nonce);

    expect(await finish(attempt, { code: 'one-time', state: attempt.state }, google)).toEqual({
      googleId: 'google-ada',
      email: 'ada@example.test',
      emailVerified: true,
      name: 'Ada',
      avatarUrl: 'https://example.test/ada.png',
    });
    expect(Object.fromEntries(google.sent[0] ?? [])).toMatchObject({
      code: 'one-time',
      code_verifier: attempt.verifier,
      redirect_uri: `${origin}/auth/callback`,
      client_secret: client.clientSecret,
    });
  });

  it('asks Google nothing when the state is not the one this browser started with', async () => {
    const { attempt } = await startGoogleSignIn(client, origin);
    const google = googleSaying(attempt.nonce);

    expect(await finish(attempt, { code: 'c', state: 'another' }, google)).toBe('SignInFailed');
    expect(await finish(attempt, { code: 'c' }, google)).toBe('SignInFailed');
    expect(await finish(null, { code: 'c', state: attempt.state }, google)).toBe('SignInFailed');
    expect(google.sent).toEqual([]);
  });

  it.each([
    ['another attempt', { nonce: 'another' }],
    ['another app', { aud: 'another-client' }],
    ['another issuer', { iss: 'https://evil.example' }],
    ['the past', { exp: 1 }],
    ['someone with no email', { email: undefined }],
  ])('turns away a token from %s', async (_what, claims) => {
    const { attempt } = await startGoogleSignIn(client, origin);

    expect(
      await finish(
        attempt,
        { code: 'c', state: attempt.state },
        googleSaying(attempt.nonce, claims),
      ),
    ).toBe('SignInFailed');
  });

  it('tells turning back at Google’s screen from a failure', async () => {
    const google = googleSaying('n');
    expect(await finish(null, { error: 'access_denied' }, google)).toBe('SignInCancelled');
    expect(await finish(null, { error: 'server_error' }, google)).toBe('SignInFailed');
  });
});
