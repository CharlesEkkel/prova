import { redirect } from '@sveltejs/kit';
import { formActions, paths } from '../../../lib/core/paths';
import { action } from '../../../lib/shell/form';
import { performanceMessage } from '../../../lib/shell/messages';
import {
  addPieceToPerformances,
  createPerformance,
  deletePerformance,
  markPerformance,
  removePieceFromPerformance,
  reorderPerformance,
  updatePerformance,
} from '../../../lib/shell/performances';
import type { Actions, PageServerLoad } from './$types';

// There is no Performance page: this route only holds the actions the shell's dialogs post to from
// whatever page the Singer is on. A Performance opens as an Overview on top of that page.
export const load: PageServerLoad = () => redirect(303, paths.home);

export const actions: Actions = {
  // Answers with the new Performance's id, so the dialog can open its Overview.
  [formActions.performances.create]: action(createPerformance, performanceMessage, (id) => ({
    id,
  })),
  [formActions.performances.update]: action(updatePerformance, performanceMessage),
  [formActions.performances.mark]: action(markPerformance, performanceMessage),
  [formActions.performances.delete]: action(deletePerformance, performanceMessage),
  [formActions.performances.addPiece]: action(addPieceToPerformances, performanceMessage),
  [formActions.performances.removePiece]: action(removePieceFromPerformance, performanceMessage),
  [formActions.performances.reorder]: action(reorderPerformance, performanceMessage),
};
