import { formActions } from '../../../lib/core/paths';
import { removeSinger, setSingerRoles } from '../../../lib/shell/admin';
import { action } from '../../../lib/shell/form';
import { adminMessage } from '../../../lib/shell/messages';
import type { Actions } from './$types';

export const actions: Actions = {
  // Approving a Pending Singer and editing a Singer's Roles are the same change.
  [formActions.singers.setRoles]: action(setSingerRoles, adminMessage),
  // Declining a Pending Singer and removing a Singer are the same change; only the wording differs.
  [formActions.singers.remove]: action(removeSinger, adminMessage),
};
