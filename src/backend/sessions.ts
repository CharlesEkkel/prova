// Sessions: who a request comes from. The browser holds a random token and the database only its
// hash. A session lasts 30 days from when it was last used, and ends at once when its row goes:
// by signing out, or with its Singer.
import { Clock, Effect, Schema } from 'effect';
import { SqlClient } from 'effect/sql';
import { permissions as everyPermission, type Permission } from '../lib/core/permissions';
import { rowAs, rowsAs } from './database';
import { ownerIds } from './owners';

const dayMs = 24 * 60 * 60 * 1000;
export const sessionMs = 30 * dayMs;

/** A session is renewed when this much of it has been used, so most requests write nothing. */
const renewAfterMs = dayMs;

/** The signed-in Singer making a call, with the Permissions they hold right now. */
export type Caller = {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
  readonly permissions: readonly Permission[];
};

const hexOf = (bytes: ArrayBuffer): string => new Uint8Array(bytes).toHex();

const hashOf = (token: string): Effect.Effect<string> =>
  Effect.promise(() => crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))).pipe(
    Effect.map(hexOf),
  );

/** Starts a session for a Singer. The token is answered this once and cannot be read back. */
export const startSession = (singerId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const token = crypto.getRandomValues(new Uint8Array(32)).toHex();
    const expiresAt = now + sessionMs;
    yield* sql`delete from sessions where expires_at <= ${now}`;
    yield* sql`insert into sessions ${sql.insert({
      token_hash: yield* hashOf(token),
      singer_id: singerId,
      expires_at: expiresAt,
    })}`;
    return { token, expiresAt: new Date(expiresAt) };
  });

export const endSession = (token: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* sql`delete from sessions where token_hash = ${yield* hashOf(token)}`;
  });

const PermissionRow = Schema.Struct({ permission: Schema.Literals(everyPermission) });

/** Everything a Singer holds: their Roles' Permissions, and all of them if they are an Owner. */
export const permissionsOf = (singerId: string) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const rows = yield* rowsAs(
      PermissionRow,
      sql`select permission from role_permissions
          where role_id in (select role_id from singer_roles where singer_id = ${singerId})
        union
        select permission from role_permissions
          where role_id = (select id from roles where builtin = 'owner')
            and ${singerId} in (${ownerIds(sql)})`,
    );
    const held = new Set(rows.map(({ permission }) => permission));
    return everyPermission.filter((permission) => held.has(permission));
  });

const SessionRow = Schema.Struct({
  id: Schema.String,
  email: Schema.String,
  displayName: Schema.String,
  expiresAt: Schema.Int,
});

/** Who holds this session, or null for no one: no token, an unknown one or an expired one. */
export const callerOf = (token: string | null) =>
  Effect.gen(function* () {
    if (token === null) return null;
    const sql = yield* SqlClient.SqlClient;
    const now = yield* Clock.currentTimeMillis;
    const hash = yield* hashOf(token);
    const found = yield* rowAs(
      SessionRow,
      sql`select s.id, s.email, s.display_name as "displayName", sessions.expires_at as "expiresAt"
        from sessions join singers s on s.id = sessions.singer_id
        where sessions.token_hash = ${hash} and sessions.expires_at > ${now}`,
    );
    if (found === null) return null;
    if (found.expiresAt - now < sessionMs - renewAfterMs) {
      yield* sql`update sessions set expires_at = ${now + sessionMs} where token_hash = ${hash}`;
    }
    const { id, email, displayName } = found;
    const caller: Caller = { id, email, displayName, permissions: yield* permissionsOf(id) };
    return caller;
  });
