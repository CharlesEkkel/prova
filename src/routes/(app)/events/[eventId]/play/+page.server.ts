import { error, redirect } from '@sveltejs/kit';
import { Effect } from 'effect';
import { homeOverviewPath, paths, playthroughOptionsOf } from '../../../../../lib/core/paths';
import { eventIdOf } from '../../../../../lib/core/events';
import { choirScoreOf } from '../../../../../lib/core/scores';
import { ask } from '../../../../../lib/shell/backend';
import { valueOrNull } from '../../../../../lib/shell/run';
import type { PageServerLoad } from './$types';

const unavailable = 'The Play-through could not be loaded. Try again in a moment.';

// The Play-through player: an Event's Pieces in running order, each with its Practice Tracks
// and choir score, as they are now. The run plays these and does not reload them as it goes.
export const load: PageServerLoad = async ({ locals: { visitor, services }, params, url }) => {
  // The gate lets only a ready Singer in here; anyone else goes back through it.
  if (visitor.stage !== 'ready') redirect(303, paths.home);
  const id = eventIdOf(params.eventId);
  if (id === null) error(404, 'There is no such Event.');

  const [loaded, voiceParts] = await Promise.all([
    // Wrapped, so a failed load (null) is told apart from an Event that is not there.
    valueOrNull(services, ask('event', { id }).pipe(Effect.map((event) => ({ event })))),
    valueOrNull(services, ask('voiceParts')),
  ]);
  if (loaded === null || voiceParts === null) error(503, unavailable);
  const { event } = loaded;
  if (event === null) error(404, 'There is no such Event.');

  // The player needs each track's length and label, and each Piece's Scores, beyond what the
  // running order carries.
  const pieces = await valueOrNull(
    services,
    Effect.all(
      event.pieces.map(({ id: pieceId, title, composer, note }) =>
        Effect.all([
          ask('practiceTracks', { piece: pieceId }),
          ask('scores', { piece: pieceId }),
        ]).pipe(
          Effect.map(([tracks, scores]) => ({
            id: pieceId,
            title,
            composer,
            note,
            tracks,
            choirScore: choirScoreOf(scores) ?? null,
          })),
        ),
      ),
      { concurrency: 'unbounded' },
    ),
  );
  if (pieces === null) error(503, unavailable);

  return {
    event: { id, name: event.name, kind: event.kind },
    pieces,
    voiceParts,
    voicePartId: visitor.voicePart.id,
    options: playthroughOptionsOf(url.searchParams),
    overview: homeOverviewPath(id),
  };
};
