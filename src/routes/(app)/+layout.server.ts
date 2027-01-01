import { error, redirect } from '@sveltejs/kit';
import { mayOpenAdmin } from '../../lib/core/admin-rules';
import { overviewParam, paths } from '../../lib/core/paths';
import {
  mayChangeRunningOrder,
  mayCreatePerformance,
  performanceActionsFor,
  performanceIdOf,
  pieceRowActionsFor,
  sidebarPerformances,
} from '../../lib/core/performances';
import type { PieceSummary } from '../../lib/core/pieces';
import { ask } from '../../lib/shell/backend';
import { loadChoirTimeZone } from '../../lib/shell/choir-time-zone';
import { valueOrNull } from '../../lib/shell/run';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals: { visitor, services }, url }) => {
  // The gate lets only a ready Singer in here; anyone else goes back through it.
  if (visitor.stage !== 'ready') redirect(303, paths.home);
  const held = visitor.permissions;
  const mayCreate = mayCreatePerformance(held);
  const overviewId = performanceIdOf(url.searchParams.get(overviewParam) ?? '');

  const [performances, choirTimeZone, repertoire, overview, voiceParts] = await Promise.all([
    valueOrNull(services, ask('performances')),
    valueOrNull(services, loadChoirTimeZone),
    // The New Performance dialog offers the Repertoire for its first Pieces.
    mayCreate ? valueOrNull(services, ask('repertoire')) : Promise.resolve([]),
    overviewId === null
      ? Promise.resolve(null)
      : valueOrNull(services, ask('performance', { id: overviewId })),
    // The Overview names the Voice Parts in what the Singer would hear.
    overviewId === null ? Promise.resolve([]) : valueOrNull(services, ask('voiceParts')),
  ]);
  if (
    performances === null ||
    choirTimeZone === null ||
    repertoire === null ||
    voiceParts === null
  ) {
    error(503, 'The Performances could not be loaded. Try again in a moment.');
  }

  return {
    singerName: visitor.singer.displayName,
    voicePartName: visitor.voicePart.name,
    voicePartId: visitor.voicePart.id,
    // Only a ready Singer sees the Admin link; the admin routes refuse everyone else regardless.
    showAdminLink: mayOpenAdmin(visitor.permissions),
    performances: sidebarPerformances(performances, new Date()),
    choirTimeZone,
    // The backend enforces these; they only decide what to show.
    mayCreatePerformance: mayCreate,
    mayChangeRunningOrder: mayChangeRunningOrder(held),
    performanceActions: performanceActionsFor(held),
    pieceRowActions: pieceRowActionsFor(held),
    repertoire: repertoire.map(({ id, title, composer }): PieceSummary => ({
      id,
      title,
      composer,
    })),
    // The Performance whose Overview is open, from `?overview=`; an unknown one opens nothing.
    overview,
    voiceParts: voiceParts.map(({ id, name }) => ({ id, name })),
  };
};
