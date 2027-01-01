// Shell: the admin portal's Roles and Singers, and the commands that change them.
import { Schema } from 'effect';
import type { MethodOutput } from '../../backend/client';
import { permissions } from '../core/permissions';
import { ask } from './backend';
import { command } from './form';

/** A Role with its Permissions and how many Singers hold it. */
export type RoleRow = MethodOutput<'roles'>[number];
/** A Singer with their Roles; one without `read` is a Pending Singer. */
export type SingerRow = MethodOutput<'singers'>[number];

const RoleFields = {
  name: Schema.String,
  permissions: Schema.Array(Schema.Literals(permissions)),
};
const permissionList = { permissions: 'permission' };

export const createRole = command(
  Schema.Struct(RoleFields),
  (role) => ask('createRole', role),
  permissionList,
);

export const updateRole = command(
  Schema.Struct({ ...RoleFields, role: Schema.String }),
  ({ role, ...fields }) => ask('updateRole', { id: role, ...fields }),
  permissionList,
);

export const deleteRole = command(Schema.Struct({ role: Schema.String }), ({ role }) =>
  ask('deleteRole', { id: role }),
);

/** Approving a Pending Singer, or editing Roles: makes the ticked Roles the Singer's Roles. */
export const setSingerRoles = command(
  Schema.Struct({ singer: Schema.String, roles: Schema.Array(Schema.String) }),
  (chosen) => ask('setSingerRoles', chosen),
  { roles: 'role' },
);

/** Removing a Singer, or declining a Pending one. */
export const removeSinger = command(Schema.Struct({ singer: Schema.String }), (chosen) =>
  ask('removeSinger', chosen),
);
