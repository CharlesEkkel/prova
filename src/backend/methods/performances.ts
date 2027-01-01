// Performances and their running orders.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient, type Statement } from 'effect/sql';
import type { PerformanceWithPieces, SidebarPerformance } from '../../lib/core/performances';
import { tidyText } from '../../lib/core/pieces';
import { trackKinds } from '../../lib/core/practice-tracks';
import { finds, listOf, rowsAs } from '../database';
import {
  Moment,
  Nothing,
  PerformanceIdSchema,
  PieceIdSchema,
  TrackIdSchema,
  freshId,
} from '../inputs';
import { method } from '../method';
import { Invalid, NotFound, Taken } from '../refusals';
import { foldText, hasLength } from '../text';
import { requirePiece } from './pieces';
import { sourceOf } from './practice-tracks';
import { isReorderOf } from './voice-parts';

const textMaxLength = 120;

const PerformanceRow = Schema.Struct({
  id: PerformanceIdSchema,
  name: Schema.String,
  startsAt: Schema.Int,
  endsAt: Schema.Int,
  isMajor: Schema.BooleanFromBit,
  venue: Schema.String,
});

const performanceRows = (sql: SqlClient.SqlClient) => sql`select id, name, starts_at as "startsAt",
  ends_at as "endsAt", is_major as "isMajor", venue from performances`;

const withMoments = <Row extends { readonly startsAt: number; readonly endsAt: number }>(
  row: Row,
) => ({ ...row, startsAt: new Date(row.startsAt), endsAt: new Date(row.endsAt) });

/** Performances with their running orders, each Piece with its tracks, the first uploaded first. */
const withPieces = (chosen: Statement.Statement<object>) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const performances = yield* rowsAs(PerformanceRow, chosen);
    const ids = listOf(performances.map(({ id }) => id));
    const entries = yield* rowsAs(
      Schema.Struct({
        performance: Schema.String,
        id: PieceIdSchema,
        title: Schema.String,
        composer: Schema.String,
      }),
      sql`select performance_id as performance, pieces.id, title, composer
        from performance_pieces join pieces on pieces.id = piece_id
        where performance_id in (select value from json_each(${ids})) order by position`,
    );
    const tracks = yield* rowsAs(
      Schema.Struct({
        piece: Schema.String,
        id: TrackIdSchema,
        voicePartId: Schema.NullOr(Schema.String),
        kind: Schema.NullOr(Schema.Literals(trackKinds)),
      }),
      sql`select piece_id as piece, id, voice_part_id as "voicePartId", kind from practice_tracks
        where piece_id in (select piece_id from performance_pieces
          where performance_id in (select value from json_each(${ids})))
        order by created_at, rowid`,
    );
    const entriesOf = Map.groupBy(entries, ({ performance }) => performance);
    const tracksOf = Map.groupBy(tracks, ({ piece }) => piece);
    return performances.map((performance): PerformanceWithPieces => ({
      ...withMoments(performance),
      pieces: (entriesOf.get(performance.id) ?? []).map(({ id, title, composer }) => ({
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

const requirePerformance = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (!(yield* finds(sql`select id from performances where id = ${id}`))) {
      return yield* new NotFound({ what: 'Performance' });
    }
  });

/** The Pieces in a Performance, in running order. */
const runningOrder = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* rowsAs(
      Schema.Struct({ piece: Schema.String }),
      sql`select piece_id as piece from performance_pieces
        where performance_id = ${id} order by position`,
    );
    return rows.map(({ piece }) => piece);
  });

const PerformanceFields = {
  name: Schema.String,
  startsAt: Moment,
  endsAt: Moment,
  venue: Schema.String,
};

/** The Performance's details as they are stored, or why the choir cannot hold it. */
const checkPerformance = (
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
    const performance = {
      name: tidyText(input.name),
      name_key: foldText(input.name),
      starts_at: input.startsAt.getTime(),
      ends_at: input.endsAt.getTime(),
      venue: tidyText(input.venue),
    };
    if (
      !hasLength(performance.name, 1, textMaxLength) ||
      !hasLength(performance.venue, 0, textMaxLength)
    ) {
      return yield* new Invalid({ rule: 'text' });
    }
    if (performance.ends_at <= performance.starts_at) return yield* new Invalid({ rule: 'times' });
    const same = sql`select id from performances where name_key = ${performance.name_key}
      and starts_at = ${performance.starts_at} and id is not ${except}`;
    if (yield* finds(same)) return yield* new Taken({ by: 'name-and-start' });
    return performance;
  });

/** Every Performance, in no particular order; `sidebarPerformances` orders them. */
const performances = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* rowsAs(PerformanceRow, performanceRows(sql));
      return rows.map((row): SidebarPerformance => {
        const { id, name, startsAt, endsAt, isMajor, venue } = withMoments(row);
        return { id, name, startsAt, endsAt, isMajor, venue };
      });
    }),
});

/** One Performance with its running order, or null when there is none with that id. */
const performance = method({
  access: 'read',
  input: Schema.Struct({ id: PerformanceIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const [found] = yield* withPieces(sql`${performanceRows(sql)} where id = ${id}`);
      return found ?? null;
    }),
});

/** Every Performance with its running order, in no particular order; `homeTimeline` orders them. */
const performancesWithPieces = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* withPieces(performanceRows(sql));
    }),
});

/** Which Performances each Piece is in: one entry per Piece per Performance. */
const performanceEntries = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowsAs(
        Schema.Struct({ pieceId: PieceIdSchema, performanceId: PerformanceIdSchema }),
        sql`select piece_id as "pieceId", performance_id as "performanceId" from performance_pieces`,
      );
    }),
});

/** Creates a Performance with its first Pieces, in the order given, and answers with its id. */
const addPerformance = method({
  access: 'append',
  input: Schema.Struct({
    ...PerformanceFields,
    isMajor: Schema.Boolean,
    pieces: Schema.Array(PieceIdSchema),
  }),
  run: ({ isMajor, pieces, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const stored = yield* checkPerformance(input, null);
      if (new Set(pieces).size !== pieces.length) return yield* new Taken({ by: 'already-in' });
      yield* Effect.forEach(pieces, requirePiece, { discard: true });
      const id = freshId(PerformanceIdSchema);
      yield* sql`insert into performances ${sql.insert({
        id,
        ...stored,
        is_major: isMajor ? 1 : 0,
        created_at: yield* Clock.currentTimeMillis,
      })}`;
      yield* sql`insert into performance_pieces (performance_id, piece_id, position)
        select ${id}, value, key + 1 from json_each(${listOf(pieces)})`;
      return id;
    }),
});

/** Changes a Performance's name, times and venue, past or upcoming. */
const updatePerformance = method({
  access: 'update',
  input: Schema.Struct({ id: PerformanceIdSchema, ...PerformanceFields }),
  run: ({ id, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePerformance(id);
      const stored = yield* checkPerformance(input, id);
      yield* sql`update performances set ${sql.update(stored)} where id = ${id}`;
    }),
});

/** Marks a Performance major, or no longer. Any number may be. */
const markPerformance = method({
  access: 'update',
  input: Schema.Struct({ id: PerformanceIdSchema, isMajor: Schema.Boolean }),
  run: ({ id, isMajor }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePerformance(id);
      yield* sql`update performances set is_major = ${isMajor ? 1 : 0} where id = ${id}`;
    }),
});

/** Adds a Piece to the end of each of these Performances, or to none if it is in one already. */
const addPieceToPerformances = method({
  access: 'update',
  input: Schema.Struct({ piece: PieceIdSchema, performances: Schema.Array(PerformanceIdSchema) }),
  run: ({ piece, performances: chosen }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePiece(piece);
      yield* Effect.forEach(
        chosen,
        (id) =>
          Effect.gen(function* () {
            yield* requirePerformance(id);
            if ((yield* runningOrder(id)).includes(piece)) {
              return yield* new Taken({ by: 'already-in' });
            }
            yield* sql`insert into performance_pieces (performance_id, piece_id, position)
              select ${id}, ${piece}, coalesce(max(position), 0) + 1
              from performance_pieces where performance_id = ${id}`;
          }),
        { discard: true },
      );
    }),
});

/** Takes a Piece out of one Performance. It stays in the Repertoire and its other Performances. */
const removePieceFromPerformance = method({
  access: 'update',
  input: Schema.Struct({ performance: PerformanceIdSchema, piece: PieceIdSchema }),
  run: ({ performance: id, piece }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const removed = sql`delete from performance_pieces
        where performance_id = ${id} and piece_id = ${piece} returning piece_id`;
      if (!(yield* finds(removed))) return yield* new NotFound({ what: 'Piece' });
    }),
});

/** Sets a Performance's whole running order. A list made from an out-of-date page is refused. */
const reorderPerformance = method({
  access: 'update',
  input: Schema.Struct({ id: PerformanceIdSchema, ordered: Schema.Array(PieceIdSchema) }),
  run: ({ id, ordered }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePerformance(id);
      if (!isReorderOf(ordered, yield* runningOrder(id))) {
        return yield* new Invalid({ rule: 'stale-list' });
      }
      // Positions are unique at every step, so the old ones go before the new ones are set.
      yield* sql`delete from performance_pieces where performance_id = ${id}`;
      yield* sql`insert into performance_pieces (performance_id, piece_id, position)
        select ${id}, value, key + 1 from json_each(${listOf(ordered)})`;
    }),
});

/** Deletes a Performance and its running order. Its Pieces stay in the Repertoire. */
const deletePerformance = method({
  access: 'delete',
  input: Schema.Struct({ id: PerformanceIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePerformance(id);
      yield* sql`delete from performances where id = ${id}`;
    }),
});

export const performanceMethods = {
  performances,
  performance,
  performancesWithPieces,
  performanceEntries,
  addPerformance,
  updatePerformance,
  markPerformance,
  addPieceToPerformances,
  removePieceFromPerformance,
  reorderPerformance,
  deletePerformance,
};
