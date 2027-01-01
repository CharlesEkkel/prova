// Roles and Singers: the admin portal. Everything needs `manage-users`, and whatever grants, takes
// away or touches `manage-users` needs `manage-admins` as well. See ADR 0002.
import { Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { mayTouch } from '../../lib/core/admin-rules';
import { permissions as everyPermission, type Permission } from '../../lib/core/permissions';
import { tidyText } from '../../lib/core/pieces';
import { finds, listOf, rowAs, rowsAs } from '../database';
import { Count, Id, Nothing } from '../inputs';
import { method } from '../method';
import { ownerIds } from '../owners';
import { Invalid, NotAllowed, NotFound, OwnerIsFixed, Taken } from '../refusals';
import { permissionsOf, type Caller } from '../sessions';
import { foldText } from '../text';

const PermissionName = Schema.Literals(everyPermission);

const inOrder = (held: readonly Permission[]): readonly Permission[] =>
  everyPermission.filter((permission) => held.includes(permission));

/** Refuses a change touching a Role or Singer with `touched` unless the caller may make it. */
const requireMayTouch = (caller: Caller, touched: readonly Permission[]) =>
  mayTouch(caller.permissions, touched)
    ? Effect.void
    : Effect.fail(new NotAllowed({ needs: 'manage-admins' }));

const GrantRow = Schema.Struct({ roleId: Schema.String, permission: PermissionName });

/** What each Role holds, by the Role's id. */
const permissionsByRole = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* rowsAs(
    GrantRow,
    sql`select role_id as "roleId", permission from role_permissions`,
  );
  const grouped = Map.groupBy(rows, ({ roleId }) => roleId);
  return (roleId: string): readonly Permission[] =>
    inOrder((grouped.get(roleId) ?? []).map(({ permission }) => permission));
});

/** Every Role, Owner and Admin first, with what it holds and how many Singers hold it. */
const roles = method({
  access: 'manage-users',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* rowsAs(
        Schema.Struct({
          id: Schema.String,
          name: Schema.String,
          isBuiltin: Schema.BooleanFromBit,
          singerCount: Count,
        }),
        sql`select id, name, builtin is not null as "isBuiltin",
            case builtin when 'owner' then (select count(*) from (${ownerIds(sql)}))
              else (select count(*) from singer_roles where role_id = roles.id) end as "singerCount"
          from roles order by builtin is null, builtin desc, name_key`,
      );
      const permissionsIn = yield* permissionsByRole;
      return rows.map((role) => ({ ...role, permissions: permissionsIn(role.id) }));
    }),
});

/** Every Singer, first signed up first, with their Roles; the ones without `read` are pending. */
const singers = method({
  access: 'manage-users',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* rowsAs(
        Schema.Struct({
          id: Schema.String,
          displayName: Schema.String,
          email: Schema.String,
          voicePart: Schema.NullOr(Schema.String),
          isOwner: Schema.BooleanFromBit,
        }),
        sql`select singers.id, display_name as "displayName", email, voice_parts.name as "voicePart",
            singers.id in (${ownerIds(sql)}) as "isOwner"
          from singers left join voice_parts on voice_parts.id = default_voice_part_id
          order by singers.created_at, singers.rowid`,
      );
      const grants = yield* rowsAs(
        Schema.Struct({ singerId: Schema.String, id: Schema.String, name: Schema.String }),
        sql`select singer_id as "singerId", roles.id, name from singer_roles
          join roles on roles.id = role_id order by name_key`,
      );
      const grantsOf = Map.groupBy(grants, ({ singerId }) => singerId);
      const permissionsIn = yield* permissionsByRole;
      return rows.map((singer) => {
        const held = (grantsOf.get(singer.id) ?? []).map(({ id, name }) => ({ id, name }));
        return {
          ...singer,
          signedUpVia: 'Direct' as const,
          roles: held,
          permissions: singer.isOwner
            ? everyPermission
            : inOrder(held.flatMap(({ id }) => permissionsIn(id))),
        };
      });
    }),
});

const RoleFields = { name: Schema.String, permissions: Schema.Array(PermissionName) };

/** The Role's name as it is stored, or why there can be no such Role. */
const checkRole = (
  input: { readonly name: string; readonly permissions: readonly Permission[] },
  except: string | null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const name = tidyText(input.name);
    if (name === '') return yield* new Invalid({ rule: 'text' });
    if (input.permissions.length === 0 || input.permissions.includes('manage-admins')) {
      return yield* new Invalid({ rule: 'role-permissions' });
    }
    const key = foldText(name);
    if (yield* finds(sql`select id from roles where name_key = ${key} and id is not ${except}`)) {
      return yield* new Taken({ by: 'name' });
    }
    return { name, name_key: key };
  });

const setRolePermissions = (role: string, held: readonly Permission[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`delete from role_permissions where role_id = ${role}`;
    yield* sql`insert into role_permissions (role_id, permission)
      select distinct ${role}, value from json_each(${listOf(held)})`;
  });

/** What a Role that may be changed holds; refuses one that is gone or built in. */
const changeableRole = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const role = yield* rowAs(
      Schema.Struct({ isBuiltin: Schema.BooleanFromBit }),
      sql`select builtin is not null as "isBuiltin" from roles where id = ${id}`,
    );
    if (role === null) return yield* new NotFound({ what: 'Role' });
    if (role.isBuiltin) return yield* new Invalid({ rule: 'built-in-role' });
    return (yield* permissionsByRole)(id);
  });

const createRole = method({
  access: 'manage-users',
  input: Schema.Struct(RoleFields),
  run: (input, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const role = yield* checkRole(input, null);
      yield* requireMayTouch(caller, input.permissions);
      const id = crypto.randomUUID();
      yield* sql`insert into roles ${sql.insert({ id, ...role })}`;
      yield* setRolePermissions(id, input.permissions);
      return id;
    }),
});

const updateRole = method({
  access: 'manage-users',
  input: Schema.Struct({ id: Id, ...RoleFields }),
  run: ({ id, ...input }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const before = yield* changeableRole(id);
      const role = yield* checkRole(input, id);
      yield* requireMayTouch(caller, [...before, ...input.permissions]);
      yield* sql`update roles set ${sql.update(role)} where id = ${id}`;
      yield* setRolePermissions(id, input.permissions);
    }),
});

/** Deletes a Role, which takes it from every Singer who held it. */
const deleteRole = method({
  access: 'manage-users',
  input: Schema.Struct({ id: Id }),
  run: ({ id }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireMayTouch(caller, yield* changeableRole(id));
      yield* sql`delete from roles where id = ${id}`;
    }),
});

/** Refuses a change to a Singer who is gone, or who is an Owner. */
const requireChangeableSinger = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (!(yield* finds(sql`select id from singers where id = ${id}`))) {
      return yield* new NotFound({ what: 'Singer' });
    }
    if (yield* finds(sql`${ownerIds(sql)} and id = ${id}`)) return yield* new OwnerIsFixed();
  });

/** Makes `roles` exactly the Roles a Singer holds. Approving a Pending Singer is this call. */
const setSingerRoles = method({
  access: 'manage-users',
  input: Schema.Struct({ singer: Id, roles: Schema.Array(Id) }),
  run: ({ singer, roles: wanted }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireChangeableSinger(singer);
      const known = yield* rowsAs(
        Schema.Struct({ id: Schema.String, isOwner: Schema.BooleanFromBit }),
        sql`select id, builtin is 'owner' as "isOwner" from roles
          where id in (select value from json_each(${listOf(wanted)}))`,
      );
      if (known.length !== new Set(wanted).size) return yield* new NotFound({ what: 'Role' });
      // Owner comes from the owner emails and is never granted.
      if (known.some(({ isOwner }) => isOwner))
        return yield* new Invalid({ rule: 'built-in-role' });

      const permissionsIn = yield* permissionsByRole;
      yield* requireMayTouch(caller, [
        ...(yield* permissionsOf(singer)),
        ...wanted.flatMap(permissionsIn),
      ]);
      yield* sql`delete from singer_roles where singer_id = ${singer}`;
      yield* sql`insert into singer_roles (singer_id, role_id)
        select distinct ${singer}, value from json_each(${listOf(wanted)})`;
    }),
});

/** Removes a Singer and signs them out everywhere. Signing in again starts a fresh Pending Singer. */
const removeSinger = method({
  access: 'manage-users',
  input: Schema.Struct({ singer: Id }),
  run: ({ singer }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireChangeableSinger(singer);
      yield* requireMayTouch(caller, yield* permissionsOf(singer));
      yield* sql`delete from singers where id = ${singer}`;
    }),
});

export const roleMethods = {
  roles,
  singers,
  createRole,
  updateRole,
  deleteRole,
  setSingerRoles,
  removeSinger,
};
