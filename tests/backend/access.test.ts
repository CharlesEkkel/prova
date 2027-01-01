// Who may call what. Every method says who may call it and the dispatcher checks; these tests go
// through all of them, so a new method that forgets to ask for a Permission fails here.
import { describe, expect, it } from 'vitest';
import { everyMethod, methods } from '../../src/backend/methods';
import { dispatch } from '../../src/backend/dispatch';
import { permissions, type Permission } from '../../src/lib/core/permissions';
import { newChoir, outcomeOf, refusalOf, valueOf } from './support';

/** The methods that need no Permission, each with why. Anything else must ask for one. */
const needNoPermission: Readonly<Record<string, string>> = {
  whoAmI: 'how the app learns who is asking, and what a Pending Singer is told about themselves',
  signIn: 'nobody is signed in yet; the app calls it only with what Google vouched for',
  signOut: 'ends only the session it is called with',
  siteSettings: 'the Colour Theme is on every page, even before signing in',
  voiceParts: 'a new Singer chooses their Voice Part before they are approved',
  chooseVoicePart: 'a new Singer saves their own Voice Part before they are approved',
};

const isPermission = (access: string): access is Permission =>
  permissions.some((permission) => permission === access);

const guarded = Object.entries(everyMethod).flatMap(([name, method]) =>
  isPermission(method.access) ? [{ name, method, access: method.access }] : [],
);

describe('every backend method', () => {
  it('asks for a Permission, apart from the ones listed here', () => {
    const open = Object.entries(everyMethod)
      .filter(([, { access }]) => !isPermission(access))
      .map(([name]) => name);

    expect(open.toSorted()).toEqual(Object.keys(needNoPermission).toSorted());
  });

  it('refuses anyone without its Permission, before it even reads what it was sent', async () => {
    const choir = await newChoir();
    const verdicts = await Promise.all(
      guarded.map(async ({ name, method, access }) => {
        const others = permissions.filter((held) => held !== access && held !== 'manage-admins');
        const everythingElse = await choir.singerHolding(...others);
        const pending = await choir.singerHolding();
        const call = (token: string | null) =>
          choir.runtime.runPromise(dispatch(method, token, 'nonsense'));
        return {
          name,
          access,
          visitor: await call(null),
          stale: await call('no-such-session'),
          pending: await call(pending.token),
          everythingElse: await call(everythingElse.token),
        };
      }),
    );

    expect(verdicts.length).toBeGreaterThan(30);
    for (const { name, access, visitor, stale, pending, everythingElse } of verdicts) {
      const notSignedIn = { ok: false, refusal: { _tag: 'NotSignedIn' } };
      const notAllowed = { ok: false, refusal: { _tag: 'NotAllowed', needs: access } };
      expect([visitor, stale], name).toEqual([notSignedIn, notSignedIn]);
      expect([pending, everythingElse], name).toEqual([notAllowed, notAllowed]);
    }
  });

  it('refuses a visitor where being signed in is enough', async () => {
    const { visitor } = await newChoir();

    expect(await refusalOf(visitor.call('voiceParts'))).toBe('NotSignedIn');
    expect(
      await refusalOf(visitor.call('chooseVoicePart', { voicePart: crypto.randomUUID() })),
    ).toBe('NotSignedIn');
  });

  it('cannot be reached by the app when only the backend itself may call it', async () => {
    const { rpc, librarian } = await newChoir();
    const hidden = Object.keys(everyMethod).filter((name) => !(name in methods));

    expect(hidden).toContain('recordTrack');
    for (const name of [...hidden, 'toString', 'nothing']) {
      expect(await rpc.ask(name, librarian.token, undefined), name).toEqual({
        ok: false,
        refusal: { _tag: 'Invalid', rule: 'input' },
      });
    }
  });

  it('refuses input that is not what it takes', async () => {
    const { rpc, librarian } = await newChoir();

    expect(await rpc.ask('deletePiece', librarian.token, { id: 'not-an-id' })).toEqual({
      ok: false,
      refusal: { _tag: 'Invalid', rule: 'input' },
    });
  });
});

describe('a Pending Singer', () => {
  it('is told who they are, and that they hold nothing', async () => {
    const choir = await newChoir();
    const pending = await choir.signIn({ name: 'Pat Pending' });

    expect(await valueOf(pending.call('whoAmI'))).toEqual({
      id: pending.id,
      email: pending.email,
      displayName: 'Pat Pending',
      permissions: [],
      voicePart: null,
    });
  });
});

describe('access follows the database', () => {
  it('lists the Permissions a Singer holds across all their Roles', async () => {
    const choir = await newChoir();
    const singer = await choir.singerHolding('read');
    await choir.grant(singer, ['append', 'read']);

    expect((await valueOf(singer.call('whoAmI')))?.permissions).toEqual(['read', 'append']);
  });

  it('applies a Role removal on the very next call, with the same session', async () => {
    const choir = await newChoir();
    const singer = await choir.singerHolding('read');
    const before = await outcomeOf(singer.call('repertoire'));

    await choir.sql`delete from singer_roles where singer_id = ${singer.id}`;

    expect(before.refused).toBeNull();
    expect(await refusalOf(singer.call('repertoire'))).toBe('NotAllowed: read');
  });

  it.each(permissions.filter((permission) => permission !== 'manage-admins'))(
    'a Role holding only %s grants exactly that',
    async (permission) => {
      const singer = await (await newChoir()).singerHolding(permission);

      expect((await valueOf(singer.call('whoAmI')))?.permissions).toEqual([permission]);
    },
  );
});
