import { error } from '@sveltejs/kit';
import { formActions } from '../../../../lib/core/paths';
import { mayChangeRunningOrder } from '../../../../lib/core/performances';
import { pieceActionsFor, pieceIdOf } from '../../../../lib/core/pieces';
import { mayUploadTrack, trackActionsFor } from '../../../../lib/core/practice-tracks';
import { choirChoiceAtUpload, mayUploadScore, scoreActionsFor } from '../../../../lib/core/scores';
import { ask } from '../../../../lib/shell/backend';
import { action } from '../../../../lib/shell/form';
import { pieceMessage, scoreMessage, trackMessage } from '../../../../lib/shell/messages';
import { loadPerformancesOfPiece } from '../../../../lib/shell/performances';
import { updatePiece } from '../../../../lib/shell/pieces';
import { deleteTrack, renameTrack } from '../../../../lib/shell/practice-tracks';
import { valueOrNull } from '../../../../lib/shell/run';
import { deleteScore, makeChoirScore, renameScore } from '../../../../lib/shell/scores';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals: { visitor, services }, params }) => {
  const id = pieceIdOf(params.pieceId);
  if (id === null) error(404, 'There is no such Piece.');
  const piece = await valueOrNull(services, ask('piece', { id }));
  if (piece === null) error(404, 'There is no such Piece.');
  const [tracks, scores, voiceParts, pieceIsIn, limits] = await Promise.all([
    valueOrNull(services, ask('practiceTracks', { piece: id })),
    valueOrNull(services, ask('scores', { piece: id })),
    valueOrNull(services, ask('voiceParts')),
    valueOrNull(services, loadPerformancesOfPiece(id)),
    valueOrNull(services, ask('uploadLimits')),
  ]);
  if (
    tracks === null ||
    scores === null ||
    voiceParts === null ||
    pieceIsIn === null ||
    limits === null
  ) {
    error(
      503,
      'The Practice Tracks, Scores and Performances could not be loaded. Try again in a moment.',
    );
  }
  const held = visitor.stage === 'ready' ? visitor.permissions : [];
  return {
    piece,
    tracks,
    scores,
    voiceParts,
    // The Performances this Piece is in; the layout has the Performances themselves.
    pieceIsIn,
    // Which Voice Part is in effect on this Piece: the Singer's default.
    voicePartId: visitor.stage === 'ready' ? visitor.voicePart.id : null,
    // The backend enforces these; they only decide what to show.
    // Editing the Piece's own details needs `update`, as in the Repertoire.
    mayEditPiece: pieceActionsFor(held).includes('edit'),
    mayAddToPerformances: mayChangeRunningOrder(held),
    mayUpload: mayUploadTrack(held),
    trackActions: trackActionsFor(held),
    uploadLimitMiB: limits.trackMiB,
    mayUploadScore: mayUploadScore(held),
    scoreActions: scoreActionsFor(held),
    choirChoice: choirChoiceAtUpload(held, scores),
    scoreUploadLimitMiB: limits.scoreMiB,
  };
};

export const actions: Actions = {
  [formActions.pieces.update]: action(updatePiece, pieceMessage),
  [formActions.tracks.rename]: action(renameTrack, trackMessage),
  [formActions.tracks.delete]: action(deleteTrack, trackMessage),
  [formActions.scores.rename]: action(renameScore, scoreMessage),
  [formActions.scores.makeChoir]: action(makeChoirScore, scoreMessage),
  [formActions.scores.delete]: action(deleteScore, scoreMessage),
};
