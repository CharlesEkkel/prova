import { error, redirect } from '@sveltejs/kit';
import { mayOpenAdmin } from '../../lib/core/admin-rules';
import { overviewParam, paths } from '../../lib/core/paths';
import {
  mayChangeRunningOrder,
  majorBannerOf,
  mayCreateEvent,
  eventActionsFor,
  eventIdOf,
  pieceRowActionsFor,
  sidebarEvents,
} from '../../lib/core/events';
import type { PieceSummary } from '../../lib/core/pieces';
import { ask } from '../../lib/shell/backend';
import { loadEventSettings } from '../../lib/shell/choir-time-zone';
import { valueOrNull } from '../../lib/shell/run';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals: { visitor, services }, url }) => {
  // The gate lets only a ready Singer in here; anyone else goes back through it.
  if (visitor.stage !== 'ready') redirect(303, paths.home);
  const held = visitor.permissions;
  const overviewId = eventIdOf(url.searchParams.get(overviewParam) ?? '');

  const [events, settings, repertoire, overview, voiceParts] = await Promise.all([
    valueOrNull(services, ask('events')),
    valueOrNull(services, loadEventSettings),
    // Search finds Pieces in it, and the New Event dialog offers it for the first ones.
    valueOrNull(services, ask('repertoire')),
    overviewId === null
      ? Promise.resolve(null)
      : valueOrNull(services, ask('event', { id: overviewId })),
    // The Overview names the Voice Parts in what the Singer would hear.
    overviewId === null ? Promise.resolve([]) : valueOrNull(services, ask('voiceParts')),
  ]);
  if (events === null || settings === null || repertoire === null || voiceParts === null) {
    error(503, 'The Events could not be loaded. Try again in a moment.');
  }

  const { choirTimeZone, majorBannerDays } = settings;
  const now = new Date();
  return {
    singerName: visitor.singer.displayName,
    voicePartName: visitor.voicePart.name,
    voicePartId: visitor.voicePart.id,
    // Only a ready Singer sees the Admin link; the admin routes refuse everyone else regardless.
    showAdminLink: mayOpenAdmin(visitor.permissions),
    events: sidebarEvents(events, now),
    majorBanner: majorBannerOf(events, now, choirTimeZone, majorBannerDays),
    choirTimeZone,
    // The backend enforces these; they only decide what to show.
    mayCreateEvent: mayCreateEvent(held),
    mayChangeRunningOrder: mayChangeRunningOrder(held),
    eventActions: eventActionsFor(held),
    pieceRowActions: pieceRowActionsFor(held),
    repertoire: repertoire.map(({ id, title, composer }): PieceSummary => ({
      id,
      title,
      composer,
    })),
    // The Event whose Overview is open, from `?overview=`; an unknown one opens nothing.
    overview,
    voiceParts: voiceParts.map(({ id, name }) => ({ id, name })),
  };
};
