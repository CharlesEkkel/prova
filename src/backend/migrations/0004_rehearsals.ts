// A Rehearsal's Pieces can each carry a note. No Performance's can, and no Event changes its kind.
import { Effect } from 'effect';
import { SqlClient } from 'effect/sql';

const refusesNote = (when: string): string => `create trigger event_pieces_note_${when}
  before ${when} on event_pieces
  when new.note <> ''
    and (select kind from events where id = new.event_id) is not 'rehearsal'
  begin select raise(abort, 'only a Rehearsal has notes on its Pieces'); end`;

const changes: readonly string[] = [
  `alter table event_pieces add column note text not null default ''
    check (length(note) <= 200)`,
  refusesNote('insert'),
  refusesNote('update'),
  `create trigger events_kind_fixed before update of kind on events when new.kind <> old.kind
    begin select raise(abort, 'an Event keeps its kind'); end`,
];

export const rehearsals = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  yield* Effect.forEach(changes, (statement) => sql.unsafe(statement), { discard: true });
});
