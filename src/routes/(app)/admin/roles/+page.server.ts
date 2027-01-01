import { formActions } from '../../../../lib/core/paths';
import { createRole, deleteRole, updateRole } from '../../../../lib/shell/admin';
import { action } from '../../../../lib/shell/form';
import { adminMessage } from '../../../../lib/shell/messages';
import type { Actions } from './$types';

export const actions: Actions = {
  [formActions.roles.create]: action(createRole, adminMessage),
  [formActions.roles.update]: action(updateRole, adminMessage),
  [formActions.roles.delete]: action(deleteRole, adminMessage),
};
