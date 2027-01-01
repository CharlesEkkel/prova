import { error, redirect } from '@sveltejs/kit';
import { paths } from '../../lib/core/paths';
import {
  dayIn,
  homeTileOf,
  homeTimeline,
  pastRowOf,
  type EventWithPieces,
} from '../../lib/core/events';
import { partNamesOf } from '../../lib/core/practice-tracks';
import { ask } from '../../lib/shell/backend';
import { valueOrNull } from '../../lib/shell/run';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals: { visitor, services }, parent }) => {
  // The gate lets only a ready Singer in here; anyone else goes back through it.
  if (visitor.stage !== 'ready') redirect(303, paths.home);
  const [events, voiceParts, { choirTimeZone }] = await Promise.all([
    valueOrNull(services, ask('eventsWithPieces')),
    valueOrNull(services, ask('voiceParts')),
    parent(),
  ]);
  if (events === null || voiceParts === null) {
    error(503, 'The Events could not be loaded. Try again in a moment.');
  }

  // One moment for the whole page, so the Today marker, the split and "In 3 days" agree.
  const now = new Date();
  const nameOf = partNamesOf(voiceParts);
  const tileOf = (event: EventWithPieces) =>
    homeTileOf(event, now, choirTimeZone, visitor.voicePart.id, nameOf);
  const { past, next, later } = homeTimeline(events, now);

  return {
    today: dayIn(now, choirTimeZone),
    past: past.map(pastRowOf),
    next: next === null ? null : tileOf(next),
    later: later.map(tileOf),
  };
};
