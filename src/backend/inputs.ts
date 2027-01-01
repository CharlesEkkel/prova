// The ids and other values the methods take, each checked as it arrives.
import { Schema } from 'effect';
import { isPerformanceId } from '../lib/core/performances';
import { isPieceId } from '../lib/core/pieces';
import { isTrackId } from '../lib/core/practice-tracks';
import { isScoreId } from '../lib/core/scores';

export const Nothing = Schema.Undefined;
export const Id = Schema.String.check(Schema.isUUID());
export const PieceIdSchema = Schema.declare(isPieceId);
export const TrackIdSchema = Schema.declare(isTrackId);
export const ScoreIdSchema = Schema.declare(isScoreId);
export const PerformanceIdSchema = Schema.declare(isPerformanceId);
export const Count = Schema.Int;

/** A Date that is a real moment. */
export const Moment = Schema.declare(
  (value: unknown): value is Date => value instanceof Date && Number.isFinite(value.getTime()),
);

/** A fresh id of this kind. */
export const freshId = <Id>(kind: Schema.ConstraintDecoder<Id>): Id =>
  Schema.decodeUnknownSync(kind)(crypto.randomUUID());
