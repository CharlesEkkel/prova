// Shell: the commands that change a Score. Uploading one is in uploads.ts.
import { Schema } from 'effect';
import { isScoreId } from '../core/scores';
import { ask } from './backend';
import { command } from './form';

const ScoreIdSchema = Schema.declare(isScoreId);
const ScoreForm = Schema.Struct({ score: ScoreIdSchema });

export const renameScore = command(
  Schema.Struct({ score: ScoreIdSchema, label: Schema.String }),
  ({ score, label }) => ask('renameScore', { id: score, label }),
);

/** Makes a Score the choir score, in place of the current one. */
export const makeChoirScore = command(ScoreForm, ({ score }) =>
  ask('makeChoirScore', { id: score }),
);

export const deleteScore = command(ScoreForm, ({ score }) => ask('deleteScore', { id: score }));
