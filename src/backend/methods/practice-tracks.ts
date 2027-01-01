// Practice Tracks. An upload is checked in full before its file is stored and again when the track is
// recorded, because the choir may have changed while the file was arriving.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import {
  combinedSource,
  trackKinds,
  trackLabelMaxLength,
  type TrackKind,
  type TrackSource,
} from '../../lib/core/practice-tracks';
import { tidyText } from '../../lib/core/pieces';
import { acceptedAudio, trackFilePath, uploadRules } from '../../lib/core/upload-rules';
import { finds, rowAs, rowsAs } from '../database';
import { Id, PieceIdSchema, TrackIdSchema, freshId } from '../inputs';
import { method } from '../method';
import { Invalid, NotFound } from '../refusals';
import { hasLength } from '../text';
import { UploadLimits } from '../upload-limits';
import { requirePiece } from './pieces';

const Kind = Schema.Literals(trackKinds);

/** What a track holds, from its row: a Voice Part and kind, or neither for the Combined Track. */
export const sourceOf = (voicePartId: string | null, kind: TrackKind | null): TrackSource =>
  voicePartId !== null && kind !== null ? { type: 'part', voicePartId, kind } : combinedSource;

/** A track's length, which its browser measured: kept when it is believable. */
const durationOf = (seconds: number | null): number | null => {
  const whole = Math.round(seconds ?? 0);
  return whole >= 1 && whole <= 86_400 ? whole : null;
};

const checkLabel = (raw: string): Effect.Effect<string, Invalid> => {
  const label = tidyText(raw);
  return hasLength(label, 0, trackLabelMaxLength)
    ? Effect.succeed(label)
    : Effect.fail(new Invalid({ rule: 'label' }));
};

const NewTrack = Schema.Struct({
  piece: PieceIdSchema,
  voicePart: Schema.NullOr(Id),
  kind: Schema.NullOr(Kind),
  label: Schema.String,
  /** Measured in the browser; null when it could not be. */
  durationSeconds: Schema.NullOr(Schema.Finite),
  contentType: Schema.String,
  size: Schema.Int,
});
export type NewTrack = typeof NewTrack.Type;

/** The new track's row but for its file, or why it cannot be added. */
const checkTrack = (input: NewTrack) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const { trackMiB } = yield* UploadLimits;
    yield* requirePiece(input.piece);
    if ((input.voicePart === null) !== (input.kind === null)) {
      return yield* new Invalid({ rule: 'kind' });
    }
    if (
      input.voicePart !== null &&
      !(yield* finds(sql`select id from voice_parts where id = ${input.voicePart}`))
    ) {
      return yield* new NotFound({ what: 'Voice Part' });
    }
    const label = yield* checkLabel(input.label);
    const type = acceptedAudio.find(({ contentType }) => contentType === input.contentType);
    if (type === undefined) return yield* new Invalid({ rule: 'wrong-type' });
    const check = uploadRules(trackMiB).check({
      name: `track.${type.extension}`,
      size: input.size,
    });
    if (!check.ok) return yield* new Invalid({ rule: check.problem });
    return { label, extension: type.extension };
  });

/** A Piece's Practice Tracks, the first uploaded first. */
const practiceTracks = method({
  access: 'read',
  input: Schema.Struct({ piece: PieceIdSchema }),
  run: ({ piece }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const rows = yield* rowsAs(
        Schema.Struct({
          id: TrackIdSchema,
          voicePartId: Schema.NullOr(Schema.String),
          kind: Schema.NullOr(Kind),
          label: Schema.String,
          durationSeconds: Schema.NullOr(Schema.Int),
        }),
        sql`select id, voice_part_id as "voicePartId", kind, label,
            duration_seconds as "durationSeconds"
          from practice_tracks where piece_id = ${piece} order by created_at, rowid`,
      );
      return rows.map(({ voicePartId, kind, ...track }) => ({
        ...track,
        source: sourceOf(voicePartId, kind),
      }));
    }),
});

/** Changes a track's label, the only thing about a track that can be changed. */
const renamePracticeTrack = method({
  access: 'update',
  input: Schema.Struct({ id: TrackIdSchema, label: Schema.String }),
  run: ({ id, label }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const tidy = yield* checkLabel(label);
      const renamed = sql`update practice_tracks set label = ${tidy} where id = ${id} returning id`;
      if (!(yield* finds(renamed))) return yield* new NotFound({ what: 'Practice Track' });
    }),
});

/** Deletes a track, and answers with the file left to remove. */
const deletePracticeTrack = method({
  access: 'delete',
  input: Schema.Struct({ id: TrackIdSchema }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const removed = yield* rowAs(
        Schema.Struct({ path: Schema.String }),
        sql`delete from practice_tracks where id = ${id} returning file_path as path`,
      );
      if (removed === null) return yield* new NotFound({ what: 'Practice Track' });
      return [removed.path];
    }),
});

export const practiceTrackMethods = { practiceTracks, renamePracticeTrack, deletePracticeTrack };

/** Checks a new track before its file is stored, and chooses its id and where the file goes. */
export const prepareTrack = method({
  access: 'append',
  input: NewTrack,
  run: (input) =>
    checkTrack(input).pipe(
      Effect.map(({ extension }) => {
        const id = freshId(TrackIdSchema);
        return { id, path: trackFilePath(input.piece, id, extension) };
      }),
    ),
});

/** Records a track whose file has been stored. */
export const recordTrack = method({
  access: 'append',
  input: Schema.Struct({ id: TrackIdSchema, path: Schema.String, upload: NewTrack }),
  run: ({ id, path, upload }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const { label } = yield* checkTrack(upload);
      yield* sql`insert into practice_tracks ${sql.insert({
        id,
        piece_id: upload.piece,
        voice_part_id: upload.voicePart,
        kind: upload.kind,
        label,
        duration_seconds: durationOf(upload.durationSeconds),
        file_path: path,
        file_size: upload.size,
        created_at: yield* Clock.currentTimeMillis,
      })}`;
      return id;
    }),
});
