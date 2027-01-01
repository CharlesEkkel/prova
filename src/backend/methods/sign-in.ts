// Who is asking, signing in and out, and a Singer's own Voice Part.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { finds, rowAs } from '../database';
import { Id, Nothing } from '../inputs';
import { method } from '../method';
import { foldEmail, grantAdminToOwners } from '../owners';
import { NotFound } from '../refusals';
import { endSession, startSession } from '../sessions';
import { VoicePartRow } from './voice-parts';

const IdRow = Schema.Struct({ id: Schema.String });

/** What Google said about the person, once the app has checked it with Google. */
const GoogleProfile = Schema.Struct({
  googleId: Schema.NonEmptyString,
  email: Schema.NonEmptyString,
  emailVerified: Schema.Boolean,
  name: Schema.NullOr(Schema.String),
  avatarUrl: Schema.NullOr(Schema.String),
});

/** Who is asking, or null for no one. Someone holding no `read` is a Pending Singer. */
const whoAmI = method({
  access: 'anyone',
  input: Nothing,
  run: (_, caller) =>
    Effect.gen(function* () {
      if (caller === null) return null;
      const sql = yield* SqlClient.SqlClient;
      const voicePart = yield* rowAs(
        VoicePartRow,
        sql`select id, name, short_label as "shortLabel" from voice_parts
          where id = (select default_voice_part_id from singers where id = ${caller.id})`,
      );
      return { ...caller, voicePart };
    }),
});

/**
 * Starts a session for the person Google vouched for, recording them as a Singer the first time and
 * bringing their name and email up to date after that.
 */
const signIn = method({
  access: 'anyone',
  input: GoogleProfile,
  run: ({ googleId, email, emailVerified, name, avatarUrl }) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const now = yield* Clock.currentTimeMillis;
      const profile = {
        display_name: name === null || name.trim() === '' ? email : name.trim(),
        email,
        email_key: foldEmail(email),
        email_verified: emailVerified ? 1 : 0,
        avatar_url: avatarUrl,
      };
      const known = yield* rowAs(IdRow, sql`select id from singers where google_id = ${googleId}`);
      const id = known?.id ?? crypto.randomUUID();
      yield* known === null
        ? sql`insert into singers ${sql.insert({ id, google_id: googleId, ...profile, created_at: now })}`
        : sql`update singers set ${sql.update(profile)} where id = ${id}`;
      yield* grantAdminToOwners;
      return yield* startSession(id);
    }),
});

const signOut = method({
  access: 'anyone',
  input: Nothing,
  run: (_, _caller, token) => (token === null ? Effect.void : endSession(token)),
});

const chooseVoicePart = method({
  access: 'signed-in',
  input: Schema.Struct({ voicePart: Id }),
  run: ({ voicePart }, caller) =>
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      if (!(yield* finds(sql`select id from voice_parts where id = ${voicePart}`))) {
        return yield* new NotFound({ what: 'Voice Part' });
      }
      yield* sql`update singers set default_voice_part_id = ${voicePart} where id = ${caller.id}`;
    }),
});

export const signInMethods = { whoAmI, signIn, signOut, chooseVoicePart };
