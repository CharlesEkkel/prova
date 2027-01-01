// Shell: the commands that change Events and their running orders. Times are typed in the Choir
// Time Zone and stored as moments.
import { Effect, Schema } from 'effect';
import { Invalid } from '../../backend/refusals';
import { isEventId, eventTimesOf } from '../core/events';
import type { PieceId } from '../core/pieces';
import { ask } from './backend';
import { loadChoirTimeZone } from './choir-time-zone';
import { command } from './form';
import { PieceIdSchema } from './pieces';

const EventIdSchema = Schema.declare(isEventId);

/** The ids of the Events a Piece is in. */
export const loadEventsOfPiece = (piece: PieceId) =>
  ask('eventEntries').pipe(
    Effect.map((entries) =>
      entries.filter(({ pieceId }) => pieceId === piece).map(({ eventId }) => eventId),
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
      const times = eventTimesOf(starts, ends, zone);
      return times === null ? Effect.fail(new Invalid({ rule: 'times' })) : Effect.succeed(times);
    }),
  );

/** Creates an Event with its first Pieces, in the order they were ticked, and answers with its id. */
export const createEvent = command(
  Schema.Struct({
    ...DetailFields,
    major: Schema.optionalKey(Schema.String),
    pieces: Schema.Array(PieceIdSchema),
  }),
  ({ name, starts, ends, venue, major, pieces }) =>
    timesIn(starts, ends).pipe(
      Effect.flatMap(({ startsAt, endsAt }) =>
        ask('addEvent', {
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

export const updateEvent = command(
  Schema.Struct({ ...DetailFields, event: EventIdSchema }),
  ({ event, name, starts, ends, venue }) =>
    timesIn(starts, ends).pipe(
      Effect.flatMap(({ startsAt, endsAt }) =>
        ask('updateEvent', { id: event, name, startsAt, endsAt, venue }),
      ),
    ),
);

export const markEvent = command(
  Schema.Struct({ event: EventIdSchema, major: Schema.Literals(['yes', 'no']) }),
  ({ event, major }) => ask('markEvent', { id: event, isMajor: major === 'yes' }),
);

export const deleteEvent = command(Schema.Struct({ event: EventIdSchema }), ({ event }) =>
  ask('deleteEvent', { id: event }),
);

export const addPieceToEvents = command(
  Schema.Struct({ piece: PieceIdSchema, events: Schema.Array(EventIdSchema) }),
  (chosen) => ask('addPieceToEvents', chosen),
  { events: 'in' },
);

export const removePieceFromEvent = command(
  Schema.Struct({ event: EventIdSchema, piece: PieceIdSchema }),
  (chosen) => ask('removePieceFromEvent', chosen),
);

export const reorderEvent = command(
  Schema.Struct({ event: EventIdSchema, pieces: Schema.Array(PieceIdSchema) }),
  ({ event, pieces }) => ask('reorderEvent', { id: event, ordered: pieces }),
  { pieces: 'piece' },
);
