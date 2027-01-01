// Signing in, sessions, and Owners, who are worked out from the owner emails on every call.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { backendClient } from '../../src/backend/client';
import { prepareDatabase } from '../../src/backend/database';
import { openNodeBackend } from '../../src/backend/hosts/node';
import { permissions } from '../../src/lib/core/permissions';
import { newChoir, refusalOf, valueOf, type Choir, type TestSinger } from './support';

const day = 24 * 60 * 60 * 1000;

afterEach(() => {
  vi.useRealTimers();
});

/** Moves the clock on by this much. Only the clock: timers run as usual. */
const pass = (ms: number): void => {
  vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + ms });
};

const heldBy = async (singer: TestSinger) => (await valueOf(singer.call('whoAmI')))?.permissions;

describe('signing in', () => {
  it('records a new person as a Singer, from what Google reported', async () => {
    const choir = await newChoir();
    const singer = await choir.signIn({
      googleId: 'google-ada',
      name: ' Ada Lovelace ',
      avatarUrl: 'https://example.test/ada.png',
    });

    expect(
      await choir.sql`select id, display_name, email, avatar_url, email_verified,
        default_voice_part_id from singers where google_id = 'google-ada'`,
    ).toEqual([
      {
        id: singer.id,
        display_name: 'Ada Lovelace',
        email: singer.email,
        avatar_url: 'https://example.test/ada.png',
        email_verified: 1,
        default_voice_part_id: null,
      },
    ]);
  });

  it.each([null, '', '  '])('uses the email when Google gives the name %j', async (name) => {
    const singer = await (await newChoir()).signIn({ name });

    expect((await valueOf(singer.call('whoAmI')))?.displayName).toBe(singer.email);
  });

  it('knows the same person again, even when their name and email have changed', async () => {
    const choir = await newChoir();
    const first = await choir.signIn({ googleId: 'g1', name: 'Old' });
    const again = await choir.signIn({ googleId: 'g1', name: 'New', email: 'new@example.test' });

    expect(again.id).toBe(first.id);
    expect(await valueOf(first.call('whoAmI'))).toMatchObject({
      displayName: 'New',
      email: 'new@example.test',
    });
  });
});

describe('a session', () => {
  it('is kept only as a hash', async () => {
    const choir = await newChoir();
    const { token, id } = await choir.signIn();

    const rows = await choir.sql`select token_hash from sessions where singer_id = ${id}`;

    expect(rows).toHaveLength(1);
    expect(rows[0]?.['token_hash']).toMatch(/^[0-9a-f]{64}$/);
    expect(rows[0]?.['token_hash']).not.toBe(token);
  });

  it('ends at once when signed out, and leaves the Singer’s other sessions', async () => {
    const choir = await newChoir();
    const phone = await choir.signIn({ googleId: 'g1' });
    const laptop = await choir.signIn({ googleId: 'g1' });

    await valueOf(phone.call('signOut'));

    expect(await valueOf(phone.call('whoAmI'))).toBeNull();
    expect(await valueOf(laptop.call('whoAmI'))).not.toBeNull();
  });

  it('lasts 30 days from when it was last used', async () => {
    const singer = await (await newChoir()).signIn();

    pass(29 * day);
    expect(await valueOf(singer.call('whoAmI'))).not.toBeNull();
    pass(29 * day);
    expect(await valueOf(singer.call('whoAmI')), 'renewed by the use before').not.toBeNull();
    pass(30 * day);
    expect(await valueOf(singer.call('whoAmI'))).toBeNull();
    expect(await refusalOf(singer.call('voiceParts'))).toBe('NotSignedIn');
  });

  it('is not written to again within a day, so most calls only read', async () => {
    const choir = await newChoir();
    const singer = await choir.signIn();
    const expiry = async () =>
      (await choir.sql`select expires_at from sessions where singer_id = ${singer.id}`)[0];
    const before = await expiry();

    pass(day / 2);
    await valueOf(singer.call('whoAmI'));
    expect(await expiry()).toEqual(before);

    pass(day);
    await valueOf(singer.call('whoAmI'));
    expect(await expiry()).not.toEqual(before);
  });

  it('is cleared away by a later sign-in once it has expired', async () => {
    const choir = await newChoir();
    const { id } = await choir.signIn();

    pass(31 * day);
    await choir.signIn();

    expect(await choir.sql`select * from sessions where singer_id = ${id}`).toEqual([]);
  });
});

describe('an Owner', () => {
  const adminSet = permissions.filter((permission) => permission !== 'manage-admins');
  const setOwners = (choir: Choir, ...emails: readonly string[]) =>
    choir.runtime.runPromise(prepareDatabase(emails));
  const rolesOf = async (choir: Choir, singer: TestSinger) =>
    (
      await choir.sql`select name from singer_roles join roles on id = role_id
        where singer_id = ${singer.id}`
    ).map((row) => row['name']);

  it('holds every Permission while their verified email is an owner email, ignoring case', async () => {
    const choir = await newChoir({ ownerEmails: [' Mixed@Example.TEST ', 'second@example.test'] });

    expect(await heldBy(await choir.signIn({ email: 'mixed@example.test' }))).toEqual(permissions);
    expect(await heldBy(await choir.signIn({ email: 'SECOND@example.test' }))).toEqual(permissions);
  });

  it('is not one when Google did not verify the email', async () => {
    const choir = await newChoir({ ownerEmails: ['a@example.test'] });

    const singer = await choir.signIn({ email: 'a@example.test', emailVerified: false });

    expect(await heldBy(singer)).toEqual([]);
  });

  it('is given Admin, at first sign-in or when their email is added, and keeps it after', async () => {
    const choir = await newChoir({ ownerEmails: ['early@example.test'] });
    const early = await choir.signIn({ email: 'early@example.test' });
    const later = await choir.signIn({ email: 'later@example.test' });
    expect(await rolesOf(choir, early)).toEqual(['Admin']);
    expect(await heldBy(later)).toEqual([]);

    await setOwners(choir, 'later@example.test');

    expect(await heldBy(later)).toEqual(permissions);
    expect(await rolesOf(choir, later)).toEqual(['Admin']);
    expect(await heldBy(early), 'demoted at once').toEqual(adminSet);
  });

  it('comes from a list that is replaced whole and is safe to set again', async () => {
    const choir = await newChoir();
    await setOwners(choir, 'a@example.test', 'A@example.test', '', ' b@example.test ');
    await setOwners(choir, 'a@example.test', 'c@example.test');

    expect(await choir.sql`select email from owner_emails order by email`).toEqual([
      { email: 'a@example.test' },
      { email: 'c@example.test' },
    ]);
  });

  it('stays one when the deployment has no owner setting at all', async () => {
    const choir = await newChoir({ ownerEmails: ['a@example.test'] });

    await choir.runtime.runPromise(prepareDatabase(null));

    expect(await heldBy(await choir.signIn({ email: 'a@example.test' }))).toEqual(permissions);
  });
});

describe('the database', () => {
  it('keeps everything when the backend is started again', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'prova-db-'));
    onTestFinished(() => rm(folder, { recursive: true }));
    const options = { database: join(folder, 'choir.db'), filesFolder: join(folder, 'files') };
    const profile = { googleId: randomUUID(), email: 'a@example.test', emailVerified: true };

    const first = await openNodeBackend(options);
    const { token } = await valueOf(
      backendClient(first, null).call('signIn', { ...profile, name: 'Ada', avatarUrl: null }),
    );
    await first.close();
    const second = await openNodeBackend(options);
    const client = backendClient(second, token);

    expect((await valueOf(client.call('whoAmI')))?.displayName).toBe('Ada');
    expect(await valueOf(client.call('voiceParts'))).toHaveLength(4);
    await second.close();
  });

  it('undoes a whole call that fails part-way', async () => {
    const choir = await newChoir();
    await choir.sql`create trigger broken before insert on singer_roles
      begin select raise(abort, 'broken'); end`;
    const email = 'owner@example.test';
    await choir.sql`insert into owner_emails (email) values (${email})`;

    const refused = await refusalOf(
      choir.visitor.call('signIn', {
        googleId: 'g1',
        email,
        emailVerified: true,
        name: null,
        avatarUrl: null,
      }),
    );

    expect(refused).toBe('BackendFailed');
    expect(await choir.sql`select id from singers where google_id = 'g1'`).toEqual([]);
  });
});
