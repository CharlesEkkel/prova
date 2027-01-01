import { redirect } from '@sveltejs/kit';
import { formActions, paths } from '../../../lib/core/paths';
import { action } from '../../../lib/shell/form';
import { eventMessage } from '../../../lib/shell/messages';
import {
  addPieceToEvents,
  createEvent,
  deleteEvent,
  markEvent,
  noteRehearsalPiece,
  removePieceFromEvent,
  reorderEvent,
  updateEvent,
} from '../../../lib/shell/events';
import type { Actions, PageServerLoad } from './$types';

// There is no Event page: this route only holds the actions the shell's dialogs post to from
// whatever page the Singer is on. An Event opens as an Overview on top of that page.
export const load: PageServerLoad = () => redirect(303, paths.home);

export const actions: Actions = {
  // Answers with the new Event's id, so the dialog can open its Overview.
  [formActions.events.create]: action(createEvent, eventMessage, (id) => ({
    id,
  })),
  [formActions.events.update]: action(updateEvent, eventMessage),
  [formActions.events.mark]: action(markEvent, eventMessage),
  [formActions.events.delete]: action(deleteEvent, eventMessage),
  [formActions.events.addPiece]: action(addPieceToEvents, eventMessage),
  [formActions.events.removePiece]: action(removePieceFromEvent, eventMessage),
  [formActions.events.note]: action(noteRehearsalPiece, eventMessage),
  [formActions.events.reorder]: action(reorderEvent, eventMessage),
};
