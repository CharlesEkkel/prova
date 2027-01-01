// What every host does to its database before using it, and how a query's rows are read.
import { Effect, Schema } from 'effect';
import { Migrator, SqlClient, type Statement } from 'effect/sql';
import { initial } from './migrations/0001_initial';
import { majorBanner } from './migrations/0002_major_banner';
import { events } from './migrations/0003_events';
import { rehearsals } from './migrations/0004_rehearsals';
import { eventNotes } from './migrations/0005_event_notes';
import { setOwnerEmails } from './owners';

export const migrations = {
  '0001_initial': initial,
  '0002_major_banner': majorBanner,
  '0003_events': events,
  '0004_rehearsals': rehearsals,
  '0005_event_notes': eventNotes,
};

/**
 * Brings the database up to date: runs the migrations it has not had, then sets the owner emails
 * from the deployment's setting. `null` (no setting) leaves the list as it is.
 */
export const prepareDatabase = (ownerEmails: readonly string[] | null) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient;
    yield* Migrator.make({})({ loader: Migrator.fromRecord(migrations) });
    if (ownerEmails !== null) yield* sql.withTransaction(setOwnerEmails(ownerEmails));
  });

/** The rows of `statement`, each decoded with `row`. Rows of another shape are a bug, not a refusal. */
export const rowsAs = <S extends Schema.ConstraintDecoder<unknown>>(
  row: S,
  statement: Statement.Statement<object>,
) =>
  statement.pipe(
    Effect.flatMap((rows) =>
      Schema.decodeUnknownEffect(Schema.Array(row))(rows).pipe(Effect.orDie),
    ),
  );

/** The first row of `statement`, or null when it has none. */
export const rowAs = <S extends Schema.ConstraintDecoder<unknown>>(
  row: S,
  statement: Statement.Statement<object>,
) => rowsAs(row, statement).pipe(Effect.map(([first]) => first ?? null));

/** Whether `statement` finds any row. */
export const finds = (statement: Statement.Statement<object>) =>
  statement.pipe(Effect.map((rows) => rows.length > 0));

/** A list to bind in `in (select value from json_each(…))`. One bound value, because a Durable Object allows only 100 in a query. */
export const listOf = (values: readonly string[]): string => JSON.stringify(values);
