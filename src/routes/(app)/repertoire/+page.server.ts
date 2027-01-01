import { error, redirect } from '@sveltejs/kit';
import { formActions, piecePath } from '../../../lib/core/paths';
import { mayChangeRunningOrder } from '../../../lib/core/performances';
import { mayAddPiece, pieceActionsFor } from '../../../lib/core/pieces';
import { ask } from '../../../lib/shell/backend';
import { action } from '../../../lib/shell/form';
import { pieceMessage } from '../../../lib/shell/messages';
import { addPiece, deletePiece, updatePiece } from '../../../lib/shell/pieces';
import { valueOrNull } from '../../../lib/shell/run';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
  const { visitor, services } = locals;
  const held = visitor.stage === 'ready' ? visitor.permissions : [];
  const mayAddToPerformances = mayChangeRunningOrder(held);
  const [pieces, performanceEntries] = await Promise.all([
    valueOrNull(services, ask('repertoire')),
    // "Add to a Performance…" ticks the ones each Piece is in already.
    mayAddToPerformances ? valueOrNull(services, ask('performanceEntries')) : Promise.resolve([]),
  ]);
  if (pieces === null || performanceEntries === null) {
    error(503, 'The Repertoire could not be loaded. Try again in a moment.');
  }
  // The backend enforces these; they only decide what to show.
  return {
    pieces,
    performanceEntries,
    mayAdd: mayAddPiece(held),
    rowActions: pieceActionsFor(held),
    mayAddToPerformances,
  };
};

export const actions: Actions = {
  // A new Piece opens its own page.
  [formActions.pieces.create]: action(addPiece, pieceMessage, (id) => redirect(303, piecePath(id))),
  [formActions.pieces.update]: action(updatePiece, pieceMessage),
  [formActions.pieces.delete]: action(deletePiece, pieceMessage),
};
