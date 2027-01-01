// Bringing a database that is already in use up to date, without losing what it holds.
import { SqliteClient } from '@effect/sql-sqlite-node';
import { Effect, ManagedRuntime } from 'effect';
import { Migrator, SqlClient } from 'effect/sql';
import { expect, it, onTestFinished } from 'vitest';
import { migrations, prepareDatabase } from '../../src/backend/database';

it('makes every Performance an Event of that kind, with its Pieces in order', async () => {
  const runtime = ManagedRuntime.make(SqliteClient.layer({ filename: ':memory:' }));
  onTestFinished(() => runtime.dispose());
  const run = <A, E>(effect: Effect.Effect<A, E, SqlClient.SqlClient>) =>
    runtime.runPromise(effect);

  // As it was before Events.
  const { '0001_initial': first, '0002_major_banner': second } = migrations;
  const before = Migrator.fromRecord({ '0001_initial': first, '0002_major_banner': second });
  await run(Migrator.make({})({ loader: before }));
  await run(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      yield* sql`insert into pieces (id, title, title_key, composer, composer_key, notes, created_at)
        values ('a', 'A', 'a', 'X', 'x', '', 0), ('b', 'B', 'b', 'X', 'x', '', 0)`;
      yield* sql`insert into performances values ('p', 'Gala', 'gala', 1, 2, 'Hall', 1, 0)`;
      yield* sql`insert into performance_pieces values ('p', 'b', 1), ('p', 'a', 2)`;
    }),
  );

  await run(prepareDatabase(null));

  const found = await run(
    Effect.gen(function* () {
      const sql = yield* SqlClient.SqlClient;
      const events = yield* sql`select * from events`;
      const pieces = yield* sql`select * from event_pieces order by position`;
      // What hung on a Performance still goes with it.
      yield* sql`delete from events`;
      const left = yield* sql`select * from event_pieces`;
      return { events, pieces, left };
    }),
  );
  expect(found.events).toEqual([
    {
      id: 'p',
      name: 'Gala',
      name_key: 'gala',
      starts_at: 1,
      ends_at: 2,
      venue: 'Hall',
      is_major: 1,
      created_at: 0,
      kind: 'performance',
      notes: '',
    },
  ]);
  expect(found.pieces).toEqual([
    { event_id: 'p', piece_id: 'b', position: 1, note: '' },
    { event_id: 'p', piece_id: 'a', position: 2, note: '' },
  ]);
  expect(found.left).toEqual([]);
});
