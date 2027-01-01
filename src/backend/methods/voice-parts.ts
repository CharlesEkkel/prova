// The choir's Voice Parts. Anyone signed in may read the list, because a new Singer chooses theirs
// before they are approved; changing it needs `manage-users`.
import { Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import {
  isCombinedTrackLabel,
  shortLabelPattern,
  voicePartNameMaxLength,
} from '../../lib/core/voice-parts';
import { tidyText } from '../../lib/core/pieces';
import { finds, listOf, rowsAs } from '../database';
import { Count, Id, Nothing } from '../inputs';
import { method } from '../method';
import { Invalid, NotFound, Taken } from '../refusals';
import { foldText, hasLength } from '../text';

export const VoicePartRow = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  shortLabel: Schema.String,
});

const shortLabel = new RegExp(`^${shortLabelPattern}$`);

/** The name and short label as they are stored, or why the list cannot hold them. */
const checkVoicePart = (
  input: { readonly name: string; readonly shortLabel: string },
  except: string | null,
) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const [name, label] = [tidyText(input.name), input.shortLabel.trim()];
    if (isCombinedTrackLabel(name) || isCombinedTrackLabel(label)) {
      return yield* new Invalid({ rule: 'reserved' });
    }
    if (!hasLength(name, 1, voicePartNameMaxLength)) return yield* new Invalid({ rule: 'text' });
    if (!shortLabel.test(label)) return yield* new Invalid({ rule: 'label' });

    const stored = {
      name,
      name_key: foldText(name),
      short_label: label,
      short_label_key: foldText(label),
    };
    const others = sql`select id from voice_parts where id is not ${except}`;
    if (yield* finds(sql`${others} and name_key = ${stored.name_key}`)) {
      return yield* new Taken({ by: 'name' });
    }
    if (yield* finds(sql`${others} and short_label_key = ${stored.short_label_key}`)) {
      return yield* new Taken({ by: 'label' });
    }
    return stored;
  });

const requireVoicePart = (id: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    if (!(yield* finds(sql`select id from voice_parts where id = ${id}`))) {
      return yield* new NotFound({ what: 'Voice Part' });
    }
  });

const voicePartIds = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const rows = yield* rowsAs(
    Schema.Struct({ id: Schema.String }),
    sql`select id from voice_parts order by position`,
  );
  return rows.map(({ id }) => id);
});

/** The choir's Voice Parts, in their set order. */
const voiceParts = method({
  access: 'signed-in',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowsAs(
        VoicePartRow,
        sql`select id, name, short_label as "shortLabel" from voice_parts order by position`,
      );
    }),
});

/** The list for the admin portal, each with how many Singers would choose again if it went. */
const adminVoiceParts = method({
  access: 'manage-users',
  input: Nothing,
  run: () =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      return yield* rowsAs(
        Schema.Struct({ ...VoicePartRow.fields, singerCount: Count }),
        sql`select id, name, short_label as "shortLabel",
            (select count(*) from singers where default_voice_part_id = voice_parts.id) as "singerCount"
          from voice_parts order by position`,
      );
    }),
});

const VoicePartFields = { name: Schema.String, shortLabel: Schema.String };

/** Adds a Voice Part at the end of the list, and answers with its id. */
const addVoicePart = method({
  access: 'manage-users',
  input: Schema.Struct(VoicePartFields),
  run: (input) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const part = yield* checkVoicePart(input, null);
      const id = crypto.randomUUID();
      yield* sql`insert into voice_parts (id, name, name_key, short_label, short_label_key, position)
        select ${id}, ${part.name}, ${part.name_key}, ${part.short_label}, ${part.short_label_key},
          coalesce(max(position), 0) + 1 from voice_parts`;
      return id;
    }),
});

/** Renames a Voice Part and sets its short label. It keeps its place in the list. */
const updateVoicePart = method({
  access: 'manage-users',
  input: Schema.Struct({ id: Id, ...VoicePartFields }),
  run: ({ id, ...input }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireVoicePart(id);
      const part = yield* checkVoicePart(input, id);
      yield* sql`update voice_parts set ${sql.update(part)} where id = ${id}`;
    }),
});

/** Whether `ordered` names exactly the ids in `current`, each once. */
export const isReorderOf = (ordered: readonly string[], current: readonly string[]): boolean =>
  ordered.length === current.length &&
  new Set(ordered).size === ordered.length &&
  ordered.every((id) => current.includes(id));

/** Sets the whole list's order. A list made from an out-of-date page is refused, not guessed at. */
const reorderVoiceParts = method({
  access: 'manage-users',
  input: Schema.Struct({ ordered: Schema.Array(Id) }),
  run: ({ ordered }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      if (!isReorderOf(ordered, yield* voicePartIds)) {
        return yield* new Invalid({ rule: 'stale-list' });
      }
      yield* sql`update voice_parts set position = listed.key + 1
        from json_each(${listOf(ordered)}) as listed where listed.value = voice_parts.id`;
    }),
});

/**
 * Removes a Voice Part; the Singers who had it choose again. The last one stays, or nobody could
 * finish choosing, and so does one with Practice Tracks, which would be stranded.
 */
const removeVoicePart = method({
  access: 'manage-users',
  input: Schema.Struct({ id: Id }),
  run: ({ id }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* requireVoicePart(id);
      if ((yield* voicePartIds).length <= 1) return yield* new Invalid({ rule: 'last-voice-part' });
      if (yield* finds(sql`select id from practice_tracks where voice_part_id = ${id} limit 1`)) {
        return yield* new Invalid({ rule: 'has-tracks' });
      }
      yield* sql`delete from voice_parts where id = ${id}`;
    }),
});

export const voicePartMethods = {
  voiceParts,
  adminVoiceParts,
  addVoicePart,
  updateVoicePart,
  reorderVoiceParts,
  removeVoicePart,
};
