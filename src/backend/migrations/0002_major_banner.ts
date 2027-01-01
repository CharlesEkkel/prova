// How many days before a Major Performance its banner starts: two weeks at first, and null to always
// show it.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';

export const majorBanner = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* sql`alter table site_settings add column major_banner_days integer default 14
    check (major_banner_days between 0 and 365)`;
});
