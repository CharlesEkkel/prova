// Every Event can have notes of its own, apart from those on a Rehearsal's Pieces.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';

export const eventNotes = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`alter table events add column notes text not null default ''
    check (length(notes) <= 2000)`;
});
