import { error } from '@sveltejs/kit';
import { mayOpenAdmin } from '../../../lib/core/admin-rules';
import { ask } from '../../../lib/shell/backend';
import { valueOrNull } from '../../../lib/shell/run';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
  const { visitor, services } = locals;
  // The backend refuses the admin operations too; this keeps the screens from rendering at all.
  if (visitor.stage !== 'ready' || !mayOpenAdmin(visitor.permissions)) {
    error(403, 'You do not have access to the admin portal.');
  }
  // Both tabs (and the counts on them) read the same two lists.
  const [singers, roles] = await Promise.all([
    valueOrNull(services, ask('singers')),
    valueOrNull(services, ask('roles')),
  ]);
  if (singers === null || roles === null) {
    error(503, 'The admin portal could not be loaded. Try again in a moment.');
  }
  return { permissions: visitor.permissions, singers, roles };
};
