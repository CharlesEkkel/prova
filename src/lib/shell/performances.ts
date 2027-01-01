// Shell: the commands that change Performances and their running orders. Times are typed in the Choir
// Time Zone and stored as moments.
import { Effect, Schema } from 'effect';
import { Invalid } from '../../backend/refusals';
import { isPerformanceId, performanceTimesOf } from '../core/performances';
import type { PieceId } from '../core/pieces';
import { ask } from './backend';
import { loadChoirTimeZone } from './choir-time-zone';
import { command } from './form';
import { PieceIdSchema } from './pieces';

const PerformanceIdSchema = Schema.declare(isPerformanceId);

/** The ids of the Performances a Piece is in. */
export const loadPerformancesOfPiece = (piece: PieceId) =>
  ask('performanceEntries').pipe(
    Effect.map((entries) =>
      entries.filter(({ pieceId }) => pieceId === piece).map(({ performanceId }) => performanceId),
    ),
  );

const DetailFields = {
  name: Schema.String,
  starts: Schema.String,
  ends: Schema.String,
  venue: Schema.String,
};

/** The times a form gave, read in the Choir Time Zone. */
const timesIn = (starts: string, ends: string) =>
  loadChoirTimeZone.pipe(
    Effect.flatMap((zone) => {
      const times = performanceTimesOf(starts, ends, zone);
      return times === null ? Effect.fail(new Invalid({ rule: 'times' })) : Effect.succeed(times);
    }),
  );

/** Creates a Performance with its first Pieces, in the order they were ticked, and answers with its id. */
export const createPerformance = command(
  Schema.Struct({
    ...DetailFields,
    major: Schema.optionalKey(Schema.String),
    pieces: Schema.Array(PieceIdSchema),
  }),
  ({ name, starts, ends, venue, major, pieces }) =>
    timesIn(starts, ends).pipe(
      Effect.flatMap(({ startsAt, endsAt }) =>
        ask('addPerformance', {
          name,
          startsAt,
          endsAt,
          venue,
          isMajor: major !== undefined,
          pieces,
        }),
      ),
    ),
  { pieces: 'piece' },
);

export const updatePerformance = command(
  Schema.Struct({ ...DetailFields, performance: PerformanceIdSchema }),
  ({ performance, name, starts, ends, venue }) =>
    timesIn(starts, ends).pipe(
      Effect.flatMap(({ startsAt, endsAt }) =>
        ask('updatePerformance', { id: performance, name, startsAt, endsAt, venue }),
      ),
    ),
);

export const markPerformance = command(
  Schema.Struct({ performance: PerformanceIdSchema, major: Schema.Literals(['yes', 'no']) }),
  ({ performance, major }) => ask('markPerformance', { id: performance, isMajor: major === 'yes' }),
);

export const deletePerformance = command(
  Schema.Struct({ performance: PerformanceIdSchema }),
  ({ performance }) => ask('deletePerformance', { id: performance }),
);

export const addPieceToPerformances = command(
  Schema.Struct({ piece: PieceIdSchema, performances: Schema.Array(PerformanceIdSchema) }),
  (chosen) => ask('addPieceToPerformances', chosen),
  { performances: 'in' },
);

export const removePieceFromPerformance = command(
  Schema.Struct({ performance: PerformanceIdSchema, piece: PieceIdSchema }),
  (chosen) => ask('removePieceFromPerformance', chosen),
);

export const reorderPerformance = command(
  Schema.Struct({ performance: PerformanceIdSchema, pieces: Schema.Array(PieceIdSchema) }),
  ({ performance, pieces }) => ask('reorderPerformance', { id: performance, ordered: pieces }),
  { pieces: 'piece' },
);
