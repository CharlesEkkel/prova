// The Repertoire's Pieces.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import {
  composerMaxLength,
  notesMaxLength,
  repertoireOrder,
  tidyText,
  titleMaxLength,
} from '../../lib/core/pieces';
import { finds, rowAs, rowsAs } from '../database';
import { Count, Nothing, PieceIdSchema, freshId } from '../inputs';
import { method } from '../method';
import { Invalid, NotFound, Taken } from '../refusals';
import { foldText, hasLength } from '../text';

const EntryRow = Schema.Struct({
  id: PieceIdSchema,
  title: Schema.String,
  composer: Schema.String,
  notes: Schema.String,
  practiceTracks: Count,
  scores: Count,
  performances: Count,
});

/** Every Piece with how much depends on it, as a query to narrow. */
const entries = (sql: SqlClient.SqlClient) => sql`select id, title, composer, notes,
    (select count(*) from practice_tracks where piece_id = pieces.id) as "practiceTracks",
    (select count(*) from scores where piece_id = pieces.id) as "scores",
    (select count(*) from performance_pieces where piece_id = pieces.id) as "performances"
  from pieces`;

export const requirePiece = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (!(yield* finds(sql`select id from pieces where id = ${id}`))) {
      return yield* new NotFound({ what: 'Piece' });
    }
  });

const PieceFields = { title: Schema.String, composer: Schema.String, notes: Schema.String };

/** The Piece's text as it is stored, or why the Repertoire cannot hold it. */
const checkPiece = (
  input: { readonly title: string; readonly composer: string; readonly notes: string },
  except: string | null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const piece = {
      title: tidyText(input.title),
      title_key: foldText(input.title),
      composer: tidyText(input.composer),
      composer_key: foldText(input.composer),
      // The notes keep their line breaks.
      notes: input.notes.trim(),
    };
    if (
      !hasLength(piece.title, 1, titleMaxLength) ||
      !hasLength(piece.composer, 1, composerMaxLength) ||
      !hasLength(piece.notes, 0, notesMaxLength)
    ) {
      return yield* new Invalid({ rule: 'text' });
    }
    const same = sql`select id from pieces where title_key = ${piece.title_key}
      and composer_key = ${piece.composer_key} and id is not ${except}`;
    if (yield* finds(same)) return yield* new Taken({ by: 'title-and-composer' });
    return piece;
  });

/** Every Piece, A to Z. */
const repertoire = method({
  access: 'read',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return repertoireOrder(yield* rowsAs(EntryRow, entries(sql)));
    }),
});

/** One Piece, or null when there is none with that id. */
const piece = method({
  access: 'read',
  input: Schema.Struct({ id: PieceIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowAs(EntryRow, sql`${entries(sql)} where id = ${id}`);
    }),
});

/** Adds a Piece, and answers with its id. `append` may set the Conductor's Notes now but not change them later. */
const addPiece = method({
  access: 'append',
  input: Schema.Struct(PieceFields),
  run: (input) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const stored = yield* checkPiece(input, null);
      const id = freshId(PieceIdSchema);
      const now = yield* Clock.currentTimeMillis;
      yield* sql`insert into pieces ${sql.insert({ id, ...stored, created_at: now })}`;
      return id;
    }),
});

const updatePiece = method({
  access: 'update',
  input: Schema.Struct({ id: PieceIdSchema, ...PieceFields }),
  run: ({ id, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePiece(id);
      yield* sql`update pieces set ${sql.update(yield* checkPiece(input, id))} where id = ${id}`;
    }),
});

/** Deletes a Piece with its tracks, Scores and places in Performances, and answers with the files left to remove. */
const deletePiece = method({
  access: 'delete',
  input: Schema.Struct({ id: PieceIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requirePiece(id);
      const files = yield* rowsAs(
        Schema.Struct({ path: Schema.String }),
        sql`select file_path as path from practice_tracks where piece_id = ${id}
          union all select file_path from scores where piece_id = ${id}`,
      );
      yield* sql`delete from pieces where id = ${id}`;
      return files.map(({ path }) => path);
    }),
});

export const pieceMethods = { repertoire, piece, addPiece, updatePiece, deletePiece };
