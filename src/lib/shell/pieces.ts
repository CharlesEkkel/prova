// Shell: the commands that change the Repertoire.
import { Schema } from 'effect';
import { isPieceId } from '../core/pieces';
import { ask } from './backend';
import { command } from './form';

export const PieceIdSchema = Schema.declare(isPieceId);

const PieceFields = { title: Schema.String, composer: Schema.String, notes: Schema.String };

/** Adds a Piece and answers with its id. */
export const addPiece = command(Schema.Struct(PieceFields), (piece) => ask('addPiece', piece));

export const updatePiece = command(
  Schema.Struct({ ...PieceFields, piece: PieceIdSchema }),
  ({ piece, ...fields }) => ask('updatePiece', { id: piece, ...fields }),
);

/** Deletes a Piece with its Practice Tracks, its Scores and their files. */
export const deletePiece = command(Schema.Struct({ piece: PieceIdSchema }), ({ piece }) =>
  ask('deletePiece', { id: piece }),
);
