// Where a stored file is, for a Singer who may open it.
import { Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { rowAs } from '../database';
import { Id, PieceIdSchema } from '../inputs';
import { method } from '../method';
import { NotFound } from '../refusals';
import { prepareScore, recordScore } from './scores';
import { prepareTrack, recordTrack } from './practice-tracks';

/** A Practice Track's or Score's file, named by what it belongs to. */
const FileOf = Schema.Struct({
  kind: Schema.Literals(['practice-track', 'score']),
  piece: PieceIdSchema,
  id: Id,
});
export type FileOf = typeof FileOf.Type;

const FileRow = Schema.Struct({ path: Schema.String, size: Schema.Int });

const locateFile = method({
  access: 'read',
  input: FileOf,
  run: ({ kind, piece, id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const isTrack = kind === 'practice-track';
      const found = yield* rowAs(
        FileRow,
        sql`select file_path as path, file_size as size
          from ${sql(isTrack ? 'practice_tracks' : 'scores')}
          where id = ${id} and piece_id = ${piece}`,
      );
      return found ?? (yield* new NotFound({ what: isTrack ? 'Practice Track' : 'Score' }));
    }),
});

/**
 * The database's half of storing and opening files. Only the backend itself calls these (see
 * backend.ts), because what they say about a file is true only if the file was really stored.
 */
export const fileMethods = { prepareTrack, recordTrack, prepareScore, recordScore, locateFile };
