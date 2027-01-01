// Scores. Like Practice Tracks, an upload is checked before its file is stored and again when the
// Score is recorded. A Piece has at most one choir score.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { tidyText } from '../../lib/core/pieces';
import { scoreLabelMaxLength } from '../../lib/core/scores';
import { acceptedScores, scoreFilePath, scoreUploadRules } from '../../lib/core/upload-rules';
import { finds, rowAs, rowsAs } from '../database';
import { PieceIdSchema, ScoreIdSchema, freshId } from '../inputs';
import { method, requirePermission } from '../method';
import { Invalid, NotFound } from '../refusals';
import type { Caller } from '../sessions';
import { hasLength } from '../text';
import { UploadLimits } from '../upload-limits';
import { requirePiece } from './pieces';

const checkLabel = (raw: string): Effect.Effect<string, Invalid> => {
  const label = tidyText(raw);
  return hasLength(label, 1, scoreLabelMaxLength)
    ? Effect.succeed(label)
    : Effect.fail(new Invalid({ rule: 'label' }));
};

const NewScore = Schema.Struct({
  piece: PieceIdSchema,
  label: Schema.String,
  makeChoirScore: Schema.Boolean,
  contentType: Schema.String,
  size: Schema.Int,
});
export type NewScore = typeof NewScore.Type;

/**
 * The new Score's label as it is stored, or why it cannot be added. `append` may mark the choir
 * score only while the Piece has none; replacing one needs `update`.
 */
const checkScore = (input: NewScore, caller: Caller) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { scoreMiB } = yield* UploadLimits;
    yield* requirePiece(input.piece);
    const label = yield* checkLabel(input.label);
    const type = acceptedScores.find(({ contentType }) => contentType === input.contentType);
    if (type === undefined) return yield* new Invalid({ rule: 'wrong-type' });
    const check = scoreUploadRules(scoreMiB).check({
      name: `score.${type.extension}`,
      size: input.size,
    });
    if (!check.ok) return yield* new Invalid({ rule: check.problem });
    const current = sql`select id from scores where piece_id = ${input.piece} and is_choir_score = 1`;
    if (input.makeChoirScore && (yield* finds(current))) yield* requirePermission(caller, 'update');
    return label;
  });

const clearChoirScore = (piece: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`update scores set is_choir_score = 0 where piece_id = ${piece} and is_choir_score = 1`;
  });

/** A Piece's Scores, the first uploaded first. */
const scores = method({
  access: 'read',
  input: Schema.Struct({ piece: PieceIdSchema }),
  run: ({ piece }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowsAs(
        Schema.Struct({
          id: ScoreIdSchema,
          label: Schema.String,
          isChoirScore: Schema.BooleanFromBit,
        }),
        sql`select id, label, is_choir_score as "isChoirScore" from scores
          where piece_id = ${piece} order by created_at, rowid`,
      );
    }),
});

const renameScore = method({
  access: 'update',
  input: Schema.Struct({ id: ScoreIdSchema, label: Schema.String }),
  run: ({ id, label }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const tidy = yield* checkLabel(label);
      const renamed = sql`update scores set label = ${tidy} where id = ${id} returning id`;
      if (!(yield* finds(renamed))) return yield* new NotFound({ what: 'Score' });
    }),
});

/** Makes a Score its Piece's choir score, in place of the current one if there is one. */
const makeChoirScore = method({
  access: 'update',
  input: Schema.Struct({ id: ScoreIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const score = yield* rowAs(
        Schema.Struct({ piece: Schema.String }),
        sql`select piece_id as piece from scores where id = ${id}`,
      );
      if (score === null) return yield* new NotFound({ what: 'Score' });
      yield* clearChoirScore(score.piece);
      yield* sql`update scores set is_choir_score = 1 where id = ${id}`;
    }),
});

/** Deletes a Score, and answers with the file left to remove. No other Score becomes the choir score. */
const deleteScore = method({
  access: 'delete',
  input: Schema.Struct({ id: ScoreIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const removed = yield* rowAs(
        Schema.Struct({ path: Schema.String }),
        sql`delete from scores where id = ${id} returning file_path as path`,
      );
      if (removed === null) return yield* new NotFound({ what: 'Score' });
      return [removed.path];
    }),
});

export const scoreMethods = { scores, renameScore, makeChoirScore, deleteScore };

/** Checks a new Score before its file is stored, and chooses its id and where the file goes. */
export const prepareScore = method({
  access: 'append',
  input: NewScore,
  run: (input, caller) =>
    checkScore(input, caller).pipe(
      Effect.map(() => {
        const id = freshId(ScoreIdSchema);
        return { id, path: scoreFilePath(input.piece, id) };
      }),
    ),
});

/** Records a Score whose file has been stored. */
export const recordScore = method({
  access: 'append',
  input: Schema.Struct({ id: ScoreIdSchema, path: Schema.String, upload: NewScore }),
  run: ({ id, path, upload }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const label = yield* checkScore(upload, caller);
      if (upload.makeChoirScore) yield* clearChoirScore(upload.piece);
      yield* sql`insert into scores ${sql.insert({
        id,
        piece_id: upload.piece,
        label,
        is_choir_score: upload.makeChoirScore ? 1 : 0,
        file_path: path,
        file_size: upload.size,
        created_at: yield* Clock.currentTimeMillis,
      })}`;
      return id;
    }),
});
