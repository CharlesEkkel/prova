import { error, redirect } from '@sveltejs/kit';
import { formActions, piecePath } from '../../../lib/core/paths';
import { mayChangeRunningOrder } from '../../../lib/core/events';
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
  const [pieces, eventEntries] = await Promise.all([
    valueOrNull(services, ask('repertoire')),
    // Each row names them, and "Add to an Event…" ticks them.
    valueOrNull(services, ask('eventEntries')),
  ]);
  if (pieces === null || eventEntries === null) {
    error(503, 'The Repertoire could not be loaded. Try again in a moment.');
  }
  // The backend enforces these; they only decide what to show.
  return {
    pieces,
    eventEntries,
    mayAdd: mayAddPiece(held),
    rowActions: pieceActionsFor(held),
    mayAddToEvents: mayChangeRunningOrder(held),
  };
};

export const actions: Actions = {
  // A new Piece opens its own page.
  [formActions.pieces.create]: action(addPiece, pieceMessage, (id) => redirect(303, piecePath(id))),
  [formActions.pieces.update]: action(updatePiece, pieceMessage),
  [formActions.pieces.delete]: action(deletePiece, pieceMessage),
};
