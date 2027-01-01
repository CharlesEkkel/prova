// A Performance becomes one kind of Event, beside Rehearsals. Every Performance stays one.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';

const changes: readonly string[] = [
  `alter table performances rename to events`,
  // Only a Performance can be major.
  `alter table events add column kind text not null default 'performance'
    check (kind in ('performance', 'rehearsal') and (kind = 'performance' or is_major = 0))`,
  `alter table performance_pieces rename to event_pieces`,
  `alter table event_pieces rename column performance_id to event_id`,
  // SQLite cannot rename an index.
  `drop index performance_pieces_piece`,
  `create index event_pieces_piece on event_pieces (piece_id)`,
];

export const events = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* Effect.forEach(changes, (statement) => sql.unsafe(statement), { discard: true });
});
