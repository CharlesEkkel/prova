// Owners: Singers whose verified email is one of the owner emails. Worked out from that list each
// time and never stored on the Singer, so taking an email off the list demotes them at once. See
// ADR 0002.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';
import { listOf } from './database';

/** An email as emails are compared: ignoring case and outer spaces. */
export const foldEmail = (email: string): string => email.trim().toLowerCase();

/** The ids of the Singers who are Owners right now, as a subquery. */
export const ownerIds = (sql: SqlClient.SqlClient) =>
  sql`select id from singers where email_verified = 1 and email_key in (select email from owner_emails)`;

/** Gives every Owner the built-in Admin Role, so losing Owner leaves them an Admin. */
export const grantAdminToOwners = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`insert or ignore into singer_roles (singer_id, role_id)
    select owners.id, roles.id from (${ownerIds(sql)}) as owners, roles where roles.builtin = 'admin'`;
});

/** Makes `emails` the whole list of owner emails. Safe to repeat: the result depends only on `emails`. */
export const setOwnerEmails = (emails: readonly string[]) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    const wanted = listOf([...new Set(emails.map(foldEmail))].filter((email) => email !== ''));
    yield* sql`delete from owner_emails where email not in (select value from json_each(${wanted}))`;
    yield* sql`insert or ignore into owner_emails (email) select value from json_each(${wanted})`;
    yield* grantAdminToOwners;
  });
