// Roles and the admin portal: who may hand out what.
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import type { Permission } from '../../src/lib/core/permissions';
import { newChoir, outcomeOf, refusalOf, valueOf, type Choir, type TestSinger } from './support';

const needsOwner = 'NotAllowed: manage-admins';

const rolesHeldBy = async (choir: Choir, { id }: Pick<TestSinger, 'id'>) =>
  (await choir.sql`select role_id from singer_roles where singer_id = ${id}`).map(
    (row) => row['role_id'],
  );

const exists = async (choir: Choir, { id }: Pick<TestSinger, 'id'>) =>
  (await choir.sql`select id from singers where id = ${id}`).length === 1;

const create = (singer: TestSinger, name: string, permissions: readonly Permission[]) =>
  singer.call('createRole', { name, permissions });

describe('the Roles a choir starts with', () => {
  it('are Owner and Admin, built in, then Contributor, Editor and Reader', async () => {
    const choir = await newChoir();
    const roles = await valueOf((await choir.owner()).call('roles'));

    expect(
      roles
        .filter(({ name }) => !name.startsWith('role-'))
        .map(({ name, isBuiltin, permissions }) => [name, isBuiltin, permissions]),
    ).toEqual([
      ['Owner', true, ['read', 'append', 'update', 'delete', 'manage-users', 'manage-admins']],
      ['Admin', true, ['read', 'append', 'update', 'delete', 'manage-users']],
      ['Contributor', false, ['read', 'append']],
      ['Editor', false, ['read', 'append', 'update']],
      ['Reader', false, ['read']],
    ]);
  });
});

describe('manage-admins', () => {
  it('cannot be put in a Role, even by an Owner', async () => {
    const owner = await (await newChoir()).owner();

    expect(await refusalOf(create(owner, 'Power', ['read', 'manage-admins']))).toBe(
      'Invalid: role-permissions',
    );
  });

  it('is not had by being given the Owner Role, even by an Owner', async () => {
    const choir = await newChoir();
    const [owner, singer] = [await choir.owner(), await choir.signIn()];

    const refused = await refusalOf(
      owner.call('setSingerRoles', { singer: singer.id, roles: [await choir.roleNamed('Owner')] }),
    );

    expect(refused).toBe('Invalid: built-in-role');
    expect(await rolesHeldBy(choir, singer)).toEqual([]);
  });

  it('is refused by the database itself, whoever writes to it', async () => {
    const choir = await newChoir();
    const singer = await choir.signIn();
    const [reader, owner] = [await choir.roleNamed('Reader'), await choir.roleNamed('Owner')];

    await expect(
      choir.sql`insert into role_permissions values (${reader}, 'manage-admins')`,
    ).rejects.toThrow();
    await expect(
      choir.sql`insert into singer_roles values (${singer.id}, ${owner})`,
    ).rejects.toThrow();
  });
});

describe('a Singer without manage-admins', () => {
  it('cannot create a Role that includes manage-users, or edit or delete one', async () => {
    const choir = await newChoir();
    const [admin, owner] = [await choir.admin(), await choir.owner()];
    const plain = await valueOf(create(owner, 'Plain', ['read']));
    const powerful = await valueOf(create(owner, 'Powerful', ['read', 'manage-users']));

    expect([
      await refusalOf(create(admin, 'New', ['read', 'manage-users'])),
      await refusalOf(
        admin.call('updateRole', { id: plain, name: 'Up', permissions: ['read', 'manage-users'] }),
      ),
      await refusalOf(
        admin.call('updateRole', { id: powerful, name: 'Down', permissions: ['read'] }),
      ),
      await refusalOf(admin.call('deleteRole', { id: powerful })),
    ]).toEqual([needsOwner, needsOwner, needsOwner, needsOwner]);
  });

  it('can neither give nor take away a Role that includes manage-users', async () => {
    const choir = await newChoir();
    const [admin, other, singer] = [await choir.admin(), await choir.admin(), await choir.signIn()];
    const adminRole = await choir.roleNamed('Admin');

    expect([
      await refusalOf(admin.call('setSingerRoles', { singer: singer.id, roles: [adminRole] })),
      await refusalOf(admin.call('setSingerRoles', { singer: other.id, roles: [] })),
    ]).toEqual([needsOwner, needsOwner]);
    expect(await rolesHeldBy(choir, singer)).toEqual([]);
    expect(await rolesHeldBy(choir, other)).toEqual([adminRole]);
  });

  it('cannot remove, or change the Roles of, a Singer who holds manage-users', async () => {
    const choir = await newChoir();
    const manager = await choir.singerHolding('read', 'manage-users');
    const holder = await choir.admin();
    const reader = await choir.roleNamed('Reader');
    const both = [await choir.roleNamed('Admin'), reader];

    expect([
      await refusalOf(manager.call('setSingerRoles', { singer: holder.id, roles: [reader] })),
      await refusalOf(manager.call('setSingerRoles', { singer: holder.id, roles: both })),
      await refusalOf(manager.call('removeSinger', { singer: holder.id })),
    ]).toEqual([needsOwner, needsOwner, needsOwner]);
    expect(await exists(choir, holder)).toBe(true);
  });

  it('can do everything else: give other Roles, build Roles and remove ordinary Singers', async () => {
    const choir = await newChoir();
    const [admin, singer] = [await choir.admin(), await choir.signIn()];
    const reader = await choir.roleNamed('Reader');

    expect([
      await refusalOf(admin.call('setSingerRoles', { singer: singer.id, roles: [reader] })),
      await refusalOf(create(admin, 'Most', ['read', 'append', 'update', 'delete'])),
      await refusalOf(admin.call('removeSinger', { singer: singer.id })),
    ]).toEqual([null, null, null]);
    expect(await exists(choir, singer)).toBe(false);
  });
});

describe('an Owner', () => {
  it('can give and take away Admin, create Roles with manage-users and remove an Admin', async () => {
    const choir = await newChoir();
    const [owner, singer, admin] = [await choir.owner(), await choir.signIn(), await choir.admin()];
    const adminRole = await choir.roleNamed('Admin');

    await valueOf(owner.call('setSingerRoles', { singer: singer.id, roles: [adminRole] }));
    expect(await rolesHeldBy(choir, singer)).toEqual([adminRole]);
    await valueOf(owner.call('setSingerRoles', { singer: singer.id, roles: [] }));
    expect(await rolesHeldBy(choir, singer)).toEqual([]);
    await valueOf(create(owner, 'Manager', ['read', 'manage-users']));
    await valueOf(owner.call('removeSinger', { singer: admin.id }));
    expect(await exists(choir, admin)).toBe(false);
  });

  it('cannot be removed or have their Roles changed in the app, even by another Owner', async () => {
    const choir = await newChoir();
    const [actor, owner] = [await choir.owner(), await choir.owner()];

    expect([
      await refusalOf(actor.call('removeSinger', { singer: owner.id })),
      await refusalOf(actor.call('setSingerRoles', { singer: owner.id, roles: [] })),
    ]).toEqual(['OwnerIsFixed', 'OwnerIsFixed']);
    expect(await rolesHeldBy(choir, owner)).toEqual([await choir.roleNamed('Admin')]);
  });
});

describe('a Role', () => {
  it('needs a name and at least one Permission, and its name is tidied', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();

    expect(await refusalOf(create(admin, '   ', ['read']))).toBe('Invalid: text');
    expect(await refusalOf(create(admin, 'Empty', []))).toBe('Invalid: role-permissions');
    await valueOf(create(admin, '  Section   leader  ', ['read', 'read']));
    expect(await choir.roleNamed('Section leader')).not.toBe('undefined');
  });

  it('has a name of its own ignoring case, with Admin and Owner already taken', async () => {
    const admin = await (await newChoir()).admin();
    await valueOf(create(admin, 'Élan', ['read']));

    for (const name of ['éLAN', ' admin ', 'OWNER']) {
      expect(await refusalOf(create(admin, name, ['read'])), name).toBe('Taken: name');
    }
  });

  it('can be renamed and given other Permissions, and may keep its own name', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const id = await valueOf(create(admin, 'Before', ['read']));
    const update = (name: string, permissions: readonly Permission[]) =>
      admin.call('updateRole', { id, name, permissions });

    expect(await refusalOf(update('After', ['append', 'read']))).toBeNull();
    expect(await refusalOf(update('reader', ['read']))).toBe('Taken: name');
    expect(await refusalOf(update('AFTER', ['append', 'read']))).toBeNull();
    expect((await valueOf(admin.call('roles'))).find((role) => role.id === id)).toMatchObject({
      name: 'AFTER',
      permissions: ['read', 'append'],
    });
  });

  it('cannot be edited or deleted when it is built in', async () => {
    const choir = await newChoir();
    const owner = await choir.owner();

    for (const name of ['Admin', 'Owner']) {
      const id = await choir.roleNamed(name);
      const edit = owner.call('updateRole', { id, name: 'X', permissions: ['read'] });
      expect(await refusalOf(edit)).toBe('Invalid: built-in-role');
      expect(await refusalOf(owner.call('deleteRole', { id }))).toBe('Invalid: built-in-role');
    }
  });

  it('is taken from every Singer who held it when it is deleted', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const holders = [await choir.signIn(), await choir.signIn()];
    const id = await valueOf(create(admin, 'Short-lived', ['read']));
    for (const { id: singer } of holders) {
      await valueOf(admin.call('setSingerRoles', { singer, roles: [id] }));
    }

    await valueOf(admin.call('deleteRole', { id }));

    for (const holder of holders) {
      expect((await valueOf(holder.call('whoAmI')))?.permissions).toEqual([]);
    }
  });
});

describe('the admin portal', () => {
  it('lists every Singer with their Voice Part, Roles and Permissions, first signed up first', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const pending = await choir.signIn({ name: 'Pat Pending' });
    const owner = await choir.owner();
    await valueOf(
      pending.call('chooseVoicePart', { voicePart: await choir.voicePartNamed('Alto') }),
    );

    const listed = await valueOf(admin.call('singers'));

    expect(listed.map(({ id }) => id)).toEqual([
      choir.librarian.id,
      admin.id,
      pending.id,
      owner.id,
    ]);
    expect(listed[2]).toEqual({
      id: pending.id,
      displayName: 'Pat Pending',
      email: pending.email,
      voicePart: 'Alto',
      signedUpVia: 'Direct',
      permissions: [],
      roles: [],
      isOwner: false,
    });
    expect(listed[1]).toMatchObject({
      isOwner: false,
      roles: [{ id: await choir.roleNamed('Admin'), name: 'Admin' }],
      permissions: ['read', 'append', 'update', 'delete', 'manage-users'],
    });
    expect(listed[3]?.isOwner).toBe(true);
    expect(listed[3]?.permissions).toContain('manage-admins');
  });

  it('approves a Pending Singer by giving them a Role', async () => {
    const choir = await newChoir();
    const [admin, pending] = [await choir.admin(), await choir.signIn()];
    const editor = await choir.roleNamed('Editor');

    await valueOf(admin.call('setSingerRoles', { singer: pending.id, roles: [editor, editor] }));

    expect((await valueOf(pending.call('whoAmI')))?.permissions).toEqual([
      'read',
      'append',
      'update',
    ]);
  });

  it('counts how many Singers hold each Role, Owners included', async () => {
    const choir = await newChoir();
    const [admin] = [await choir.admin(), await choir.owner()];

    const roles = await valueOf(admin.call('roles'));
    const counts = Object.fromEntries(roles.map(({ name, singerCount }) => [name, singerCount]));

    expect(counts).toMatchObject({ Owner: 1, Admin: 2, Reader: 0 });
  });

  it('removes a Singer and signs them out, and they start afresh if they come back', async () => {
    const choir = await newChoir();
    const [admin, leaver] = [await choir.admin(), await choir.signIn({ googleId: 'leaver' })];
    await choir.grant(leaver, ['read']);

    await valueOf(admin.call('removeSinger', { singer: leaver.id }));

    expect(await valueOf(leaver.call('whoAmI'))).toBeNull();
    const back = await choir.signIn({ googleId: 'leaver' });
    expect(back.id).not.toBe(leaver.id);
    expect((await valueOf(back.call('whoAmI')))?.permissions).toEqual([]);
  });

  it('says what is missing when a Role or Singer is gone', async () => {
    const choir = await newChoir();
    const admin = await choir.admin();
    const gone = randomUUID();

    expect([
      await refusalOf(admin.call('setSingerRoles', { singer: gone, roles: [] })),
      await refusalOf(admin.call('removeSinger', { singer: gone })),
      await refusalOf(admin.call('deleteRole', { id: gone })),
      await refusalOf(admin.call('updateRole', { id: gone, name: 'X', permissions: ['read'] })),
      await refusalOf(admin.call('setSingerRoles', { singer: choir.librarian.id, roles: [gone] })),
    ]).toEqual([
      'NotFound: Singer',
      'NotFound: Singer',
      'NotFound: Role',
      'NotFound: Role',
      'NotFound: Role',
    ]);
  });

  it('does not let a Singer approve themselves', async () => {
    const choir = await newChoir();
    const singer = await choir.signIn();
    const roles = [await choir.roleNamed('Reader')];

    const outcome = await outcomeOf(singer.call('setSingerRoles', { singer: singer.id, roles }));

    expect(outcome.refused).toBe('NotAllowed: manage-users');
    expect(await rolesHeldBy(choir, singer)).toEqual([]);
  });
});
