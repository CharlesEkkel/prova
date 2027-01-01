// Events and their running orders.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient, type Statement } from 'effect/sql';
import type { EventWithPieces, SidebarEvent } from '../../lib/core/events';
import { tidyText } from '../../lib/core/pieces';
import { trackKinds } from '../../lib/core/practice-tracks';
import { finds, listOf, rowsAs } from '../database';
import { Moment, Nothing, EventIdSchema, PieceIdSchema, TrackIdSchema, freshId } from '../inputs';
import { method } from '../method';
import { Invalid, NotFound, Taken } from '../refusals';
import { foldText, hasLength } from '../text';
import { requirePiece } from './pieces';
import { sourceOf } from './practice-tracks';
import { isReorderOf } from './voice-parts';

const textMaxLength = 120;

const EventRow = Schema.Struct({
  id: EventIdSchema,
  name: Schema.String,
  startsAt: Schema.Int,
  endsAt: Schema.Int,
  isMajor: Schema.BooleanFromBit,
  venue: Schema.String,
});

const eventRows = (sql: SqlClient.SqlClient) => sql`select id, name, starts_at as "startsAt",
  ends_at as "endsAt", is_major as "isMajor", venue from events`;

const withMoments = <Row extends { readonly startsAt: number; readonly endsAt: number }>(
  row: Row,
) => ({ ...row, startsAt: new Date(row.startsAt), endsAt: new Date(row.endsAt) });

/** Events with their running orders, each Piece with its tracks, the first uploaded first. */
const withPieces = (chosen: Statement.Statement<object>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const events = yield* rowsAs(EventRow, chosen);
    const ids = listOf(events.map(({ id }) => id));
    const entries = yield* rowsAs(
      Schema.Struct({
        event: Schema.String,
        id: PieceIdSchema,
        title: Schema.String,
        composer: Schema.String,
      }),
      sql`select event_id as event, pieces.id, title, composer
        from event_pieces join pieces on pieces.id = piece_id
        where event_id in (select value from json_each(${ids})) order by position`,
    );
    const tracks = yield* rowsAs(
      Schema.Struct({
        piece: Schema.String,
        id: TrackIdSchema,
        voicePartId: Schema.NullOr(Schema.String),
        kind: Schema.NullOr(Schema.Literals(trackKinds)),
      }),
      sql`select piece_id as piece, id, voice_part_id as "voicePartId", kind from practice_tracks
        where piece_id in (select piece_id from event_pieces
          where event_id in (select value from json_each(${ids})))
        order by created_at, rowid`,
    );
    const entriesOf = Map.groupBy(entries, ({ event }) => event);
    const tracksOf = Map.groupBy(tracks, ({ piece }) => piece);
    return events.map((event): EventWithPieces => ({
      ...withMoments(event),
      pieces: (entriesOf.get(event.id) ?? []).map(({ id, title, composer }) => ({
        id,
        title,
        composer,
        tracks: (tracksOf.get(id) ?? []).map(({ id: track, voicePartId, kind }) => ({
          id: track,
          source: sourceOf(voicePartId, kind),
        })),
      })),
    }));
  });

const requireEvent = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (!(yield* finds(sql`select id from events where id = ${id}`))) {
      return yield* new NotFound({ what: 'Event' });
    }
  });

/** The Pieces in an Event, in running order. */
const runningOrder = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* rowsAs(
      Schema.Struct({ piece: Schema.String }),
      sql`select piece_id as piece from event_pieces
        where event_id = ${id} order by position`,
    );
    return rows.map(({ piece }) => piece);
  });

const EventFields = {
  name: Schema.String,
  startsAt: Moment,
  endsAt: Moment,
  venue: Schema.String,
};

/** The Event's details as they are stored, or why the choir cannot hold it. */
const checkEvent = (
  input: {
    readonly name: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly venue: string;
  },
  except: string | null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const event = {
      name: tidyText(input.name),
      name_key: foldText(input.name),
      starts_at: input.startsAt.getTime(),
      ends_at: input.endsAt.getTime(),
      venue: tidyText(input.venue),
    };
    if (!hasLength(event.name, 1, textMaxLength) || !hasLength(event.venue, 0, textMaxLength)) {
      return yield* new Invalid({ rule: 'text' });
    }
    if (event.ends_at <= event.starts_at) return yield* new Invalid({ rule: 'times' });
    const same = sql`select id from events where name_key = ${event.name_key}
      and starts_at = ${event.starts_at} and id is not ${except}`;
    if (yield* finds(same)) return yield* new Taken({ by: 'name-and-start' });
    return event;
  });

/** Every Event, in no particular order; `sidebarEvents` orders them. */
const events = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* rowsAs(EventRow, eventRows(sql));
      return rows.map((row): SidebarEvent => {
        const { id, name, startsAt, endsAt, isMajor, venue } = withMoments(row);
        return { id, name, startsAt, endsAt, isMajor, venue };
      });
    }),
});

/** One Event with its running order, or null when there is none with that id. */
const event = method({
  access: 'read',
  input: Schema.Struct({ id: EventIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [found] = yield* withPieces(sql`${eventRows(sql)} where id = ${id}`);
      return found ?? null;
    }),
});

/** Every Event with its running order, in no particular order; `homeTimeline` orders them. */
const eventsWithPieces = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* withPieces(eventRows(sql));
    }),
});

/** Which Events each Piece is in: one entry per Piece per Event. */
const eventEntries = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowsAs(
        Schema.Struct({ pieceId: PieceIdSchema, eventId: EventIdSchema }),
        sql`select piece_id as "pieceId", event_id as "eventId" from event_pieces`,
      );
    }),
});

/** Creates an Event with its first Pieces, in the order given, and answers with its id. */
const addEvent = method({
  access: 'append',
  input: Schema.Struct({
    ...EventFields,
    isMajor: Schema.Boolean,
    pieces: Schema.Array(PieceIdSchema),
  }),
  run: ({ isMajor, pieces, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const stored = yield* checkEvent(input, null);
      if (new Set(pieces).size !== pieces.length) return yield* new Taken({ by: 'already-in' });
      yield* Effect.forEach(pieces, requirePiece, { discard: true });
      const id = freshId(EventIdSchema);
      yield* sql`insert into events ${sql.insert({
        id,
        ...stored,
        is_major: isMajor ? 1 : 0,
        created_at: yield* Clock.currentTimeMillis,
      })}`;
      yield* sql`insert into event_pieces (event_id, piece_id, position)
        select ${id}, value, key + 1 from json_each(${listOf(pieces)})`;
      return id;
    }),
});

/** Changes an Event's name, times and venue, past or upcoming. */
const updateEvent = method({
  access: 'update',
  input: Schema.Struct({ id: EventIdSchema, ...EventFields }),
  run: ({ id, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireEvent(id);
      const stored = yield* checkEvent(input, id);
      yield* sql`update events set ${sql.update(stored)} where id = ${id}`;
    }),
});

/** Marks an Event major, or no longer. Any number may be. */
const markEvent = method({
  access: 'update',
  input: Schema.Struct({ id: EventIdSchema, isMajor: Schema.Boolean }),
  run: ({ id, isMajor }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireEvent(id);
      yield* sql`update events set is_major = ${isMajor ? 1 : 0} where id = ${id}`;
    }),
});

/** Adds a Piece to the end of each of these Events, or to none if it is in one already. */
const addPieceToEvents = method({
  access: 'update',
  input: Schema.Struct({ piece: PieceIdSchema, events: Schema.Array(EventIdSchema) }),
  run: ({ piece, events: chosen }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePiece(piece);
      yield* Effect.forEach(
        chosen,
        (id) =>
          Effect.gen(function* () {
            yield* requireEvent(id);
            if ((yield* runningOrder(id)).includes(piece)) {
              return yield* new Taken({ by: 'already-in' });
            }
            yield* sql`insert into event_pieces (event_id, piece_id, position)
              select ${id}, ${piece}, coalesce(max(position), 0) + 1
              from event_pieces where event_id = ${id}`;
          }),
        { discard: true },
      );
    }),
});

/** Takes a Piece out of one Event. It stays in the Repertoire and its other Events. */
const removePieceFromEvent = method({
  access: 'update',
  input: Schema.Struct({ event: EventIdSchema, piece: PieceIdSchema }),
  run: ({ event: id, piece }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const removed = sql`delete from event_pieces
        where event_id = ${id} and piece_id = ${piece} returning piece_id`;
      if (!(yield* finds(removed))) return yield* new NotFound({ what: 'Piece' });
    }),
});

/** Sets an Event's whole running order. A list made from an out-of-date page is refused. */
const reorderEvent = method({
  access: 'update',
  input: Schema.Struct({ id: EventIdSchema, ordered: Schema.Array(PieceIdSchema) }),
  run: ({ id, ordered }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireEvent(id);
      if (!isReorderOf(ordered, yield* runningOrder(id))) {
        return yield* new Invalid({ rule: 'stale-list' });
      }
      // Positions are unique at every step, so the old ones go before the new ones are set.
      yield* sql`delete from event_pieces where event_id = ${id}`;
      yield* sql`insert into event_pieces (event_id, piece_id, position)
        select ${id}, value, key + 1 from json_each(${listOf(ordered)})`;
    }),
});

/** Deletes an Event and its running order. Its Pieces stay in the Repertoire. */
const deleteEvent = method({
  access: 'delete',
  input: Schema.Struct({ id: EventIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireEvent(id);
      yield* sql`delete from events where id = ${id}`;
    }),
});

export const eventMethods = {
  events,
  event,
  eventsWithPieces,
  eventEntries,
  addEvent,
  updateEvent,
  markEvent,
  addPieceToEvents,
  removePieceFromEvent,
  reorderEvent,
  deleteEvent,
};
