// Events and their running orders.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient, type Statement } from 'effect/sql';
import { choirTimeZoneOf, defaultChoirTimeZone } from '../../lib/core/choir-time';
import {
  dayIn,
  eventKinds,
  eventNotesMaxLength,
  noteMaxLength,
  weeklyTimes,
  type EventKind,
  type EventWithPieces,
  type SidebarEvent,
} from '../../lib/core/events';
import type { PieceId } from '../../lib/core/pieces';
import { tidyText } from '../../lib/core/pieces';
import { trackKinds } from '../../lib/core/practice-tracks';
import { finds, listOf, rowAs, rowsAs } from '../database';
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
  kind: Schema.Literals(eventKinds),
  name: Schema.String,
  startsAt: Schema.Int,
  endsAt: Schema.Int,
  isMajor: Schema.BooleanFromBit,
  venue: Schema.String,
  notes: Schema.String,
});

const NotedPiece = Schema.Struct({ id: PieceIdSchema, note: Schema.String });
type NotedPiece = typeof NotedPiece.Type;

const eventRows = (sql: SqlClient.SqlClient) => sql`select id, kind, name, starts_at as "startsAt",
  ends_at as "endsAt", is_major as "isMajor", venue, notes from events`;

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
        note: Schema.String,
      }),
      sql`select event_id as event, pieces.id, title, composer, note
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
      pieces: (entriesOf.get(event.id) ?? []).map(({ id, title, composer, note }) => ({
        id,
        title,
        composer,
        note,
        tracks: (tracksOf.get(id) ?? []).map(({ id: track, voicePartId, kind }) => ({
          id: track,
          source: sourceOf(voicePartId, kind),
        })),
      })),
    }));
  });

/** What kind of Event this is; refused when there is none. */
const requireEvent = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const found = yield* rowAs(
      Schema.Struct({ kind: Schema.Literals(eventKinds) }),
      sql`select kind from events where id = ${id}`,
    );
    return found ?? (yield* new NotFound({ what: 'Event' }));
  });

/** An Event's Pieces in order, each with its note; only a Rehearsal's have any. */
const piecesOf = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    return yield* rowsAs(
      NotedPiece,
      sql`select piece_id as id, note from event_pieces
        where event_id = ${id} order by position`,
    );
  });

/** Gives an Event that has none these Pieces, in this order. */
const putPieces = (id: string, pieces: readonly NotedPiece[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`insert into event_pieces (event_id, piece_id, position, note)
      select ${id}, value ->> 'id', key + 1, value ->> 'note'
      from json_each(${JSON.stringify(pieces)})`;
  });

/** A note as it is stored: one line. Refused when it is too long. */
const checkNote = (raw: string): Effect.Effect<string, Invalid> => {
  const note = tidyText(raw);
  return hasLength(note, 0, noteMaxLength)
    ? Effect.succeed(note)
    : Effect.fail(new Invalid({ rule: 'note' }));
};

const EventFields = {
  name: Schema.String,
  startsAt: Moment,
  endsAt: Moment,
  venue: Schema.String,
  notes: Schema.String,
};

/** The Event's details as they are stored, or why the choir cannot hold it. */
const checkEvent = (
  input: {
    readonly name: string;
    readonly startsAt: Date;
    readonly endsAt: Date;
    readonly venue: string;
    readonly notes: string;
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
      // The notes keep their line breaks.
      notes: input.notes.trim(),
    };
    if (
      !hasLength(event.name, 1, textMaxLength) ||
      !hasLength(event.venue, 0, textMaxLength) ||
      !hasLength(event.notes, 0, eventNotesMaxLength)
    ) {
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
        const { id, kind, name, startsAt, endsAt, isMajor, venue } = withMoments(row);
        return { id, kind, name, startsAt, endsAt, isMajor, venue };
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

/** First Pieces that can be stored: each in the Repertoire and there once, with a note that fits. */
const checkPieces = (pieces: readonly NotedPiece[]) =>
  Effect.gen(function* () {
    if (new Set(pieces.map(({ id }) => id)).size !== pieces.length) {
      return yield* new Taken({ by: 'already-in' });
    }
    yield* Effect.forEach(pieces, ({ id }) => requirePiece(id), { discard: true });
    return yield* Effect.forEach(pieces, ({ id, note }) =>
      checkNote(note).pipe(Effect.map((checked) => ({ id, note: checked }))),
    );
  });

/** Stores a checked Event with its Pieces, and answers with its id. */
const insertEvent = (
  kind: EventKind,
  isMajor: boolean,
  stored: Effect.Success<ReturnType<typeof checkEvent>>,
  pieces: readonly NotedPiece[],
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const id = freshId(EventIdSchema);
    yield* sql`insert into events ${sql.insert({
      id,
      kind,
      ...stored,
      is_major: isMajor ? 1 : 0,
      created_at: yield* Clock.currentTimeMillis,
    })}`;
    yield* putPieces(id, pieces);
    return id;
  });

const withoutNotes = (pieces: readonly PieceId[]): readonly NotedPiece[] =>
  pieces.map((id) => ({ id, note: '' }));

/** Creates a Performance with its first Pieces, in the order given, and answers with its id. */
const addPerformance = method({
  access: 'append',
  input: Schema.Struct({
    ...EventFields,
    isMajor: Schema.Boolean,
    pieces: Schema.Array(PieceIdSchema),
  }),
  run: ({ isMajor, pieces, ...input }) =>
    Effect.gen(function* () {
      const stored = yield* checkEvent(input, null);
      const chosen = yield* checkPieces(withoutNotes(pieces));
      return yield* insertEvent('performance', isMajor, stored, chosen);
    }),
});

const choirTimeZone = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const row = yield* rowAs(
    Schema.Struct({ zone: Schema.String }),
    sql`select choir_time_zone as zone from site_settings`,
  );
  return choirTimeZoneOf(row?.zone ?? '') ?? defaultChoirTimeZone;
});

/**
 * Creates a Rehearsal with its practice list, and with `repeatUntil` (a date such as `2027-06-29`)
 * one like it each week up to that day. They share nothing afterwards. All are created or none is.
 * Answers with the id of the first.
 */
const addRehearsals = method({
  access: 'append',
  input: Schema.Struct({
    ...EventFields,
    pieces: Schema.Array(NotedPiece),
    repeatUntil: Schema.NullOr(Schema.String),
  }),
  run: ({ pieces, repeatUntil, startsAt, endsAt, ...input }) =>
    Effect.gen(function* () {
      const zone = yield* choirTimeZone;
      const first = { startsAt, endsAt };
      const times = repeatUntil === null ? [first] : weeklyTimes(first, repeatUntil, zone);
      if (times === null) return yield* new Invalid({ rule: 'repeat' });
      const chosen = yield* checkPieces(pieces);
      const ids = yield* Effect.forEach(times, (each) =>
        checkEvent({ ...input, ...each }, null).pipe(
          Effect.mapError((refusal) =>
            refusal._tag === 'Taken' && times.length > 1
              ? new Taken({ by: refusal.by, on: dayIn(each.startsAt, zone) })
              : refusal,
          ),
          Effect.flatMap((stored) => insertEvent('rehearsal', false, stored, chosen)),
        ),
      );
      return ids[0] ?? (yield* new Invalid({ rule: 'repeat' }));
    }),
});

/** Changes an Event's name, times, venue and notes, past or upcoming. */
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

/** Marks a Performance major, or no longer. Any number may be. */
const markEvent = method({
  access: 'update',
  input: Schema.Struct({ id: EventIdSchema, isMajor: Schema.Boolean }),
  run: ({ id, isMajor }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { kind } = yield* requireEvent(id);
      if (isMajor && kind !== 'performance') {
        return yield* new Invalid({ rule: 'not-a-performance' });
      }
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
            if ((yield* piecesOf(id)).some((other) => other.id === piece)) {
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

/** Writes a Piece's note for one Rehearsal, or clears it when empty. */
const noteRehearsalPiece = method({
  access: 'update',
  input: Schema.Struct({ event: EventIdSchema, piece: PieceIdSchema, note: Schema.String }),
  run: ({ event: id, piece, note: raw }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { kind } = yield* requireEvent(id);
      if (kind !== 'rehearsal') return yield* new Invalid({ rule: 'note' });
      const note = yield* checkNote(raw);
      const noted = sql`update event_pieces set note = ${note}
        where event_id = ${id} and piece_id = ${piece} returning piece_id`;
      if (!(yield* finds(noted))) return yield* new NotFound({ what: 'Piece' });
    }),
});

/** Puts an Event's Pieces in this order, each keeping its note. A list made from an out-of-date page is refused. */
const reorderEvent = method({
  access: 'update',
  input: Schema.Struct({ id: EventIdSchema, ordered: Schema.Array(PieceIdSchema) }),
  run: ({ id, ordered }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireEvent(id);
      const pieces = yield* piecesOf(id);
      const ids = pieces.map((piece) => piece.id);
      if (!isReorderOf(ordered, ids)) return yield* new Invalid({ rule: 'stale-list' });
      const noteOf = new Map<string, string>(pieces.map((piece) => [piece.id, piece.note]));
      // Positions are unique at every step, so the old ones go before the new ones are set.
      yield* sql`delete from event_pieces where event_id = ${id}`;
      yield* putPieces(
        id,
        ordered.map((piece) => ({ id: piece, note: noteOf.get(piece) ?? '' })),
      );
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
  addPerformance,
  addRehearsals,
  updateEvent,
  markEvent,
  addPieceToEvents,
  removePieceFromEvent,
  noteRehearsalPiece,
  reorderEvent,
  deleteEvent,
};
